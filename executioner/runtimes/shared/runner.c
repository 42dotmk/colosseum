/*
 * runner: runs one participant program and judges it on CPU time, not on wall-clock time.
 *
 * Why: a wall-clock limit makes the verdict depend on how busy the machine is (other jobs, a noisy
 * neighbour, container throttling). CPU time is what the program itself consumed, so scheduling, CPU quotas
 * and queueing do not change it. What no software can remove is the speed of the silicon itself: shared
 * caches, frequency scaling and hybrid (fast and slow) cores change how long the same instructions take.
 * Judging hosts should therefore use homogeneous cores at a fixed frequency and not run other heavy work.
 *
 * Usage:
 *   runner --cpu SECONDS --wall SECONDS [--mem MB] [--rss MB] [--fsize MB] [--time-file PATH] [--uid UID] -- cmd args...
 *
 *   --cpu        CPU time limit (user + system, all threads and reaped children)
 *   --wall       safety net only: stops programs that wait without using the CPU (sleep, blocked read)
 *   --mem        address space limit (RLIMIT_AS), checked by the kernel on every allocation
 *   --rss        limit on the memory the program really uses, for languages whose runtime reserves far more address
 *                space than it touches (Go, Java, C#, JavaScript). Memory touched between two checks can pass the limit
 *                for a moment, but the peak is compared once more at the end
 *   --fsize      largest file the program may write (stdout redirected to a file counts), in MB
 *   --time-file  receives the CPU seconds the program used, for example "0.123"
 *   --mem-file   receives the peak resident memory of the program in MB, for example "52.31"
 *   --uid        run the program as this unprivileged user (and group), with no way to regain privileges
 *   --confine    the program may start threads but no other processes (their CPU time and memory would escape the
 *                limits, and they could outlive the run), and no System V or message queue objects (they stay after
 *                the run, so a program could pass the input of one test on to the next). Memory that is not counted as
 *                memory of the process (memfd, shared anonymous mappings) is refused as well
 *
 * Exit status: 124 CPU limit exceeded, 125 wall-clock safety net hit, 137 --rss limit exceeded, otherwise the program's own status
 * (128 + signal when it was killed by a signal).
 */
#define _GNU_SOURCE
#include <errno.h>
#include <grp.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <math.h>
#include <sched.h>
#include <signal.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/resource.h>
#include <sys/syscall.h>
#include <sys/time.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

static double mono_now(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return ts.tv_sec + ts.tv_nsec / 1e9;
}

/* CPU seconds used so far by the process (all threads) and the children it already reaped. */
static double cpu_used(pid_t pid) {
  char path[64], buf[1024];
  snprintf(path, sizeof path, "/proc/%d/stat", (int)pid);
  FILE *f = fopen(path, "r");
  if (!f) return -1;
  size_t n = fread(buf, 1, sizeof buf - 1, f);
  fclose(f);
  buf[n] = 0;
  char *p = strrchr(buf, ')'); /* the command name may contain spaces and parentheses */
  if (!p) return -1;
  unsigned long ut, st;
  long cut, cst;
  if (sscanf(p + 2, "%*c %*d %*d %*d %*d %*d %*u %*u %*u %*u %*u %lu %lu %ld %ld", &ut, &st, &cut, &cst) != 4) return -1;
  return (double)(ut + st + cut + cst) / (double)sysconf(_SC_CLK_TCK);
}

/* Resident memory in MB right now. */
static double rss_used(pid_t pid) {
  char path[64];
  long pages = 0;
  snprintf(path, sizeof path, "/proc/%d/statm", (int)pid);
  FILE *f = fopen(path, "r");
  if (!f) return 0;
  if (fscanf(f, "%*d %ld", &pages) != 1) pages = 0;
  fclose(f);
  return pages * (sysconf(_SC_PAGESIZE) / 1048576.0);
}

static void limit(int resource, rlim_t soft, rlim_t hard) {
  struct rlimit rl = {soft, hard};
  setrlimit(resource, &rl);
}

#if defined(__x86_64__)
#define NATIVE_ARCH AUDIT_ARCH_X86_64
#elif defined(__aarch64__)
#define NATIVE_ARCH AUDIT_ARCH_AARCH64
#else
#error "runner: add the seccomp architecture of this CPU"
#endif

#define DENY(error) BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ERRNO | (error))
#define LOAD(field) BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, field))
#define DENY_CALL(number, error) BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, (number), 0, 1), DENY(error)

/* Starting a process, creating IPC objects that outlive it and memory that --rss and --mem do not see fail with EPERM. Starting a thread is clone() with CLONE_THREAD. */
static int forbid_escapes(int allow_no_seccomp) {
  struct sock_filter filter[] = {
      LOAD(arch), /* the 32-bit calls have other numbers */
      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, NATIVE_ARCH, 1, 0),
      DENY(EPERM),
      LOAD(nr),
#if defined(__x86_64__)
      BPF_JUMP(BPF_JMP | BPF_JGE | BPF_K, 0x40000000, 0, 1), /* x32 */
      DENY(EPERM),
      DENY_CALL(__NR_fork, EPERM),
      DENY_CALL(__NR_vfork, EPERM),
#endif
      DENY_CALL(__NR_shmget, EPERM),
      DENY_CALL(__NR_semget, EPERM),
      DENY_CALL(__NR_msgget, EPERM),
      DENY_CALL(__NR_mq_open, EPERM),
      DENY_CALL(__NR_memfd_create, EPERM),
      DENY_CALL(447, EPERM), /* memfd_secret */
      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_mmap, 0, 5),
      LOAD(args[3]),
      BPF_STMT(BPF_ALU | BPF_AND | BPF_K, MAP_SHARED | MAP_ANONYMOUS),
      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, MAP_SHARED | MAP_ANONYMOUS, 0, 1),
      DENY(EPERM),
      BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
      DENY_CALL(435, ENOSYS), /* clone3: its flags cannot be inspected, and libc falls back to clone */
      BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_clone, 0, 3),
      LOAD(args[0]),
      BPF_JUMP(BPF_JMP | BPF_JSET | BPF_K, CLONE_THREAD, 1, 0),
      DENY(EPERM),
      BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
  };
  struct sock_fprog program = {sizeof filter / sizeof filter[0], filter};
  if (prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &program) == 0) return 0;
  /* user-mode CPU emulation (qemu) has no seccomp: the process limit of the container still applies there */
  return allow_no_seccomp && errno == EINVAL ? 0 : -1;
}

int main(int argc, char **argv) {
  double cpu_limit = 10, wall_limit = 60;
  long mem_mb = 0, rss_mb = 0, fsize_mb = 0;
  const char *time_file = NULL, *mem_file = NULL;
  long uid = -1;
  int confine = 0, allow_no_seccomp = 0;
  int i = 1;
  for (; i < argc; i++) {
    if (!strcmp(argv[i], "--")) { i++; break; }
    if (!strcmp(argv[i], "--confine")) { confine = 1; continue; }
    if (!strcmp(argv[i], "--allow-no-seccomp")) { allow_no_seccomp = 1; continue; }
    if (i + 1 >= argc) break;
    if (!strcmp(argv[i], "--cpu")) cpu_limit = atof(argv[++i]);
    else if (!strcmp(argv[i], "--wall")) wall_limit = atof(argv[++i]);
    else if (!strcmp(argv[i], "--mem")) mem_mb = atol(argv[++i]);
    else if (!strcmp(argv[i], "--rss")) rss_mb = atol(argv[++i]);
    else if (!strcmp(argv[i], "--fsize")) fsize_mb = atol(argv[++i]);
    else if (!strcmp(argv[i], "--time-file")) time_file = argv[++i];
    else if (!strcmp(argv[i], "--mem-file")) mem_file = argv[++i];
    else if (!strcmp(argv[i], "--uid")) uid = atol(argv[++i]);
    else { fprintf(stderr, "runner: unknown option %s\n", argv[i]); return 2; }
  }
  if (i >= argc) { fprintf(stderr, "runner: no command\n"); return 2; }

  pid_t pid = fork();
  if (pid < 0) { perror("runner: fork"); return 2; }
  if (pid == 0) {
    /* own process group, so everything the program starts can be stopped together. As the leader of a session it
       cannot move to another group and survive the kill below. */
    setsid();
    limit(RLIMIT_CORE, 0, 0);
    if (mem_mb > 0) limit(RLIMIT_AS, (rlim_t)mem_mb << 20, (rlim_t)mem_mb << 20);
    if (fsize_mb > 0) limit(RLIMIT_FSIZE, (rlim_t)fsize_mb << 20, (rlim_t)fsize_mb << 20);
    /* backstop in whole seconds, in case this supervisor were ever stopped */
    limit(RLIMIT_CPU, (rlim_t)ceil(cpu_limit) + 2, (rlim_t)ceil(cpu_limit) + 3);
    if (uid >= 0) {
      if (setgroups(0, NULL) != 0 || setgid((gid_t)uid) != 0 || setuid((uid_t)uid) != 0) {
        perror("runner: cannot drop privileges");
        _exit(126);
      }
    }
    if ((uid >= 0 || confine) && prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0) {
      perror("runner: no_new_privs");
      _exit(126);
    }
    if (confine && forbid_escapes(allow_no_seccomp) != 0) {
      perror("runner: seccomp");
      _exit(126);
    }
    execvp(argv[i], &argv[i]);
    perror("runner: exec");
    _exit(127);
  }

  const double started = mono_now();
  const struct timespec tick = {0, 2 * 1000 * 1000}; /* 2 ms */
  int status = 0, reason = 0; /* 1 = cpu, 2 = wall, 3 = memory */
  struct rusage ru;
  memset(&ru, 0, sizeof ru);

  for (;;) {
    pid_t w = wait4(pid, &status, WNOHANG, &ru);
    if (w == pid) break;
    if (w < 0 && errno != EINTR) break;
    double cpu = cpu_used(pid);
    if (cpu > cpu_limit) reason = 1;
    else if (mono_now() - started > wall_limit) reason = 2;
    else if (rss_mb > 0 && rss_used(pid) > rss_mb) reason = 3;
    if (reason) {
      kill(-pid, SIGKILL);
      kill(pid, SIGKILL); /* in case it has not reached setsid() yet */
      while (wait4(pid, &status, 0, &ru) < 0 && errno == EINTR) {}
      break;
    }
    nanosleep(&tick, NULL);
  }
  kill(-pid, SIGKILL); /* nothing the program started may outlive it */

  double used = (ru.ru_utime.tv_sec + ru.ru_utime.tv_usec / 1e6 + ru.ru_stime.tv_sec + ru.ru_stime.tv_usec / 1e6);
  /* a program that finished between two checks but used more than its limit is still over the limit */
  if (!reason && used > cpu_limit) reason = 1;
  if (!reason && rss_mb > 0 && ru.ru_maxrss / 1024.0 > rss_mb) reason = 3;

  if (mem_file) {
    /* peak resident memory of the program in MB (the largest of it and the children it waited for) */
    FILE *f = fopen(mem_file, "w");
    if (f) { fprintf(f, "%.2f\n", ru.ru_maxrss / 1024.0); fclose(f); }
  }
  if (time_file) {
    FILE *f = fopen(time_file, "w");
    if (f) { fprintf(f, "%.3f\n", used); fclose(f); }
  }
  if (reason == 1) return 124;
  if (reason == 2) return 125;
  if (reason == 3) return 137;
  if (WIFEXITED(status)) return WEXITSTATUS(status);
  if (WIFSIGNALED(status)) return 128 + WTERMSIG(status);
  return 1;
}
