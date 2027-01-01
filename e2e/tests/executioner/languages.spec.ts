import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getScaffold } from '../../../web/src/pages/CompetePage/starterTemplates';
import { createAdminSession, loginUser } from '../../helpers/api';
import { IMAGE_BASE, LANGUAGES, execute, executeMany } from '../../helpers/executioner';
import { World, submitAndWait } from '../../helpers/world';

/**
 * Every language must behave the same: right answers count, the limits hold and nothing gets out of the sandbox.
 * Skipped for languages whose image is not built (npm run runtimes:build).
 */
type Programs = {
  /** prints the sum of the two numbers in the input */
  sum: string;
  loop: string;
  /** keeps allocating and using memory */
  memory: string;
  broken: string;
  /** starts another program and then prints "started" */
  spawn: string;
  /** the numbers 19 and 23, and 40 and -50, for a language that does not read text */
  inputs?: string[];
  /** SQL is only checked when it runs */
  brokenError?: string;
};

const PROGRAMS = {
  c: {
    sum: '#include <stdio.h>\nint main(void){long long a,b;scanf("%lld%lld",&a,&b);printf("%lld\\n",a+b);}',
    loop: 'int main(void){volatile int x=0;while(1)x++;}',
    memory:
      '#include <stdlib.h>\n#include <string.h>\nint main(void){while(1){char*p=malloc(1<<20);memset(p,1,1<<20);}}',
    broken: 'int main(void){return x;}',
    spawn:
      '#include <stdio.h>\n#include <unistd.h>\nint main(void){if(fork()<0)return 1;puts("started");}',
  },
  cpp: {
    sum: '#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<"\\n";}',
    loop: 'int main(){volatile int x=0;while(true)x=x+1;}',
    memory:
      '#include <cstring>\nint main(){while(true){char*p=new char[1<<20];std::memset(p,1,1<<20);}}',
    broken: 'int main(){return x;}',
    spawn:
      '#include <cstdio>\n#include <unistd.h>\nint main(){if(fork()<0)return 1;puts("started");}',
  },
  csharp: {
    sum: "var p = Console.ReadLine()!.Split(' ').Select(long.Parse).ToArray(); Console.WriteLine(p[0] + p[1]);",
    loop: 'for (;;);',
    memory:
      'var v = new List<byte[]>(); for (;;) { var b = new byte[1 << 20]; Array.Fill(b, (byte)1); v.Add(b); }',
    broken: 'int x = "a";',
    spawn: 'System.Diagnostics.Process.Start("ls").WaitForExit(); Console.WriteLine("started");',
  },
  go: {
    sum: 'package main\nimport "fmt"\nfunc main() { var a, b int; fmt.Scan(&a, &b); fmt.Println(a + b) }',
    loop: 'package main\nfunc main() { for {} }',
    memory:
      'package main\nvar v [][]byte\nfunc main() { for { b := make([]byte, 1<<20); for i := range b { b[i] = 1 }; v = append(v, b) } }',
    broken: 'package main\nfunc main() { x }',
    spawn:
      'package main\nimport ("fmt"; "os/exec")\nfunc main() { if e := exec.Command("/bin/ls").Run(); e != nil { panic(e) }; fmt.Println("started") }',
  },
  java: {
    // the public class decides the name of the file
    sum: 'import java.util.*; public class Solution { public static void main(String[] x) { Scanner s = new Scanner(System.in); System.out.println(s.nextLong() + s.nextLong()); } }',
    loop: 'class Main { public static void main(String[] x) { for (;;); } }',
    memory:
      'import java.util.*; class Program { public static void main(String[] x) { List<byte[]> v = new ArrayList<>(); for (;;) v.add(new byte[1 << 20]); } }',
    broken: 'class Program { int x = "a"; }',
    spawn:
      'class Program { public static void main(String[] x) throws Exception { new ProcessBuilder("ls").start().waitFor(); System.out.println("started"); } }',
  },
  javascript: {
    sum: 'const [a, b] = require("fs").readFileSync(0, "utf8").split(" ").map(Number); console.log(a + b);',
    loop: 'for (;;);',
    memory: 'const v = []; for (;;) v.push(new Array(1e5).fill(1.5));',
    broken: 'function (',
    spawn: 'require("child_process").execSync("ls"); console.log("started");',
  },
  python: {
    sum: 'a, b = map(int, input().split())\nprint(a + b)',
    loop: 'while True: pass',
    memory: 'v = []\nwhile True: v.append(bytearray(b"1" * (1 << 20)))',
    broken: 'def (',
    spawn: 'import subprocess\nsubprocess.run(["ls"], check=True)\nprint("started")',
  },
  rust: {
    sum: 'fn main() { let s = std::io::read_to_string(std::io::stdin()).unwrap(); println!("{}", s.split_whitespace().map(|x| x.parse::<i64>().unwrap()).sum::<i64>()); }',
    loop: 'fn main() { let mut x = 0u64; loop { x = std::hint::black_box(x + 1); } }',
    memory: 'fn main() { let mut v = vec![]; loop { v.push(vec![1u8; 1 << 20]); } }',
    broken: 'fn main() { x }',
    spawn: 'fn main() { std::process::Command::new("ls").status().unwrap(); println!("started"); }',
  },
  sql: {
    sum: 'SELECT a + b FROM numbers; -- the tables are the input',
    loop: 'WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n) SELECT count(*) FROM n;',
    memory:
      'CREATE TABLE big AS WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n) SELECT randomblob(1000000) FROM n;',
    broken: 'SELEC 1;',
    spawn: ".shell echo started\nSELECT 'started';",
    inputs: ['19, 23', '40, -50'].map(
      (row) =>
        `CREATE TABLE numbers(a INTEGER, b INTEGER);\nINSERT INTO numbers VALUES (${row});\n`,
    ),
    brokenError: 'near "SELEC": syntax error',
  },
  typescript: {
    sum: 'import { readFileSync } from "fs";\nenum Base { Ten = 10 }\nconst name: number[] = readFileSync(0, "utf8").split(" ").map((x) => parseInt(x, Base.Ten)); console.log(name[0] + name[1]);',
    loop: 'for (;;);',
    memory: 'const v: number[][] = []; for (;;) v.push(new Array(1e5).fill(1.5));',
    broken: 'const x: number = "a";',
    spawn: 'import { execSync } from "child_process"; execSync("ls"); console.log("started");',
  },
  zig: {
    sum: `const std = @import("std");
pub fn main() !void {
    var input: [100]u8 = undefined;
    var it = std.mem.tokenizeAny(u8, input[0..std.os.linux.read(0, &input, 100)], " \\n");
    const a = try std.fmt.parseInt(i64, it.next().?, 10);
    const b = try std.fmt.parseInt(i64, it.next().?, 10);
    var output: [50]u8 = undefined;
    const text = try std.fmt.bufPrint(&output, "{d}\\n", .{a + b});
    _ = std.os.linux.write(1, text.ptr, text.len);
}`,
    loop: 'pub fn main() void { var x: u64 = 0; while (true) { x +%= 1; @import("std").mem.doNotOptimizeAway(x); } }',
    memory:
      'const std = @import("std");\npub fn main() !void { while (true) { const m = try std.heap.page_allocator.alloc(u8, 1 << 20); @memset(m, 1); std.mem.doNotOptimizeAway(m.ptr); } }',
    broken: 'pub fn main() void { x; }',
    spawn:
      'const linux = @import("std").os.linux;\npub fn main() void { const r: isize = @bitCast(linux.fork()); if (r < 0) @panic("fork"); _ = linux.write(1, "started\\n", 8); }',
  },
} satisfies Record<string, Programs>;
type Language = keyof typeof PROGRAMS;

const LIMITS = { maxCpuTime: 1, maxMemory: 256 };
const imageName = (language: Language) => `${IMAGE_BASE}${LANGUAGES.runtimes[language]}:latest`;

const skipWithoutImage = (language: Language) => {
  const runtime = LANGUAGES.runtimes[language];
  const { RUNTIME } = process.env;
  test.skip(!!RUNTIME && RUNTIME !== runtime, `only ${RUNTIME} is tested`);
  let present = true;
  try {
    execFileSync('docker', ['image', 'inspect', imageName(language)], { stdio: 'ignore' });
  } catch {
    present = false;
  }
  // Without this the executioner would pull the published image and that would be tested instead
  if (RUNTIME && !present) throw new Error(`${imageName(language)} is not built`);
  test.skip(!present, `build it with: npm run runtimes:build ${runtime}`);
};

for (const [language, programs] of Object.entries(PROGRAMS) as [Language, Programs][]) {
  test.describe(language, () => {
    test.beforeAll(() => {
      skipWithoutImage(language);
    });

    test('solves a problem, and is stopped at the limits', async () => {
      const [sums, loop, memory, broken, spawned] = await Promise.all([
        executeMany(
          programs.sum,
          { ...LIMITS, language },
          {},
          programs.inputs ?? ['19 23\n', '40 -50\n'],
        ),
        execute(programs.loop, { ...LIMITS, language }),
        execute(programs.memory, { ...LIMITS, language, maxCpuTime: 5 }),
        execute(programs.broken, { ...LIMITS, language }),
        execute(programs.spawn, { ...LIMITS, language }),
      ]);
      expect(sums.map((run) => [run.stdout, run.stderr, run.ok])).toEqual([
        ['42\n', '', true],
        ['-10\n', '', true],
      ]);
      expect(loop.ok).toBe(false);
      expect(loop.stderr).toContain('Execution exceeded 1s');
      expect(memory.ok).toBe(false);
      expect(memory.stderr).toContain('Memory limit exceeded (256MB)');
      expect(broken.ok).toBe(false);
      expect(broken.stderr).toContain(programs.brokenError ?? 'Compilation error');
      expect(spawned.ok).toBe(false);
      expect(spawned.stdout).not.toContain('started');
    });

    test('a program finds no place to leave data for the next test', () => {
      const script =
        'set -e; /exc/close-storage.sh; touch /tmp/canary; chmod 666 /tmp/canary; set +e; /exc/runner --cpu 60 --wall 60 --uid 65534 -- ' +
        'find / -path /proc -prune -o -path /sys -prune -o -writable ! -type l ! -type c -print 2>/dev/null; echo checked';
      const writable = execFileSync(
        'docker',
        ['run', '--rm', '-i', '--entrypoint', 'bash', imageName(language)],
        { input: script, encoding: 'utf8' },
      );
      // the canary shows that the search does find what is writable
      expect(writable.trim().split('\n')).toEqual(['/tmp/canary', 'checked']);
    });
  });
}

test('java runs the class that has main, whatever it is called', async () => {
  skipWithoutImage('java');
  const main = 'public static void main(String[] a) { System.out.println("ok"); }';
  const programs = [
    `class Solution { ${main} }`,
    `// public class Old {\n/* public class Older { */ class Main { String s = "} public class X {"; ${main} }`,
    `class Program { public static class Node {} ${main} }`,
    `class Helper { static void main(int x) { } } public final class Answer { ${main} }`,
    `public record Point(int x) { ${main} }`,
    `package contest.day1; public class Main { ${main} }`,
    'public void main() { System.out.println("ok"); } class Helper { }',
  ];
  const runs = await Promise.all(
    programs.map((code) => execute(code, { ...LIMITS, language: 'java' })),
  );
  expect(runs.map((run) => [run.stdout, run.stderr])).toEqual(programs.map(() => ['ok\n', '']));
});

test('sql prints rows, keeps to its tables and says whose mistake it was', async () => {
  skipWithoutImage('sql');
  const tables =
    "CREATE TABLE staff(id INTEGER, name TEXT, boss INTEGER, pay REAL);\nINSERT INTO staff VALUES (1, 'Ana; a', NULL, 900), (2, 'Čedo', 1, 700.5);";
  const request = { ...LIMITS, language: 'sql' } as const;
  const query = `-- the best paid first
SELECT s.name, b.name, s.pay, rank() OVER (ORDER BY s.pay DESC)
FROM staff s LEFT JOIN staff b ON b.id = s.boss ORDER BY s.pay DESC;
DELETE FROM staff; SELECT count(*) FROM staff`;
  // The second test case gets its tables anew
  const runs = await executeMany(query, request, {}, [tables, tables, 'CREATE TABL staff;']);
  const rows = 'Ana; a|NULL|900.0|1\nČedo|Ana; a|700.5|2\n0\n';
  expect(runs.map((run) => [run.stdout, run.ok])).toEqual([
    [rows, true],
    [rows, true],
    ['', false],
  ]);
  expect(runs[2].stderr).toContain('Please tell the organizers');

  const refused = {
    "ATTACH '/exc/program/main.sql' AS x": 'not authorized',
    "VACUUM INTO '/tmp/copy'": 'authorization denied',
    "SELECT load_extension('x')": 'not authorized',
    "SELECT readfile('/etc/passwd')": 'no such function',
    'SELECT "nmae" FROM staff': 'should this be a string literal in single-quotes',
  };
  const attempts = await Promise.all(
    Object.keys(refused).map((code) => execute(code, request, {}, tables)),
  );
  Object.values(refused).forEach((reason, i) => {
    expect(attempts[i].ok).toBe(false);
    expect(attempts[i].stderr).toContain(reason);
  });
});

test('memory that is not counted as memory of the program is refused', async () => {
  skipWithoutImage('c');
  const program = `#define _GNU_SOURCE
#include <fcntl.h>
#include <stdio.h>
#include <sys/mman.h>
int main(void) {
  int zero = open("/dev/zero", O_RDWR);
  printf("%d %d %d %d\\n", memfd_create("x", 0) < 0,
         mmap(0, 4096, PROT_READ, MAP_SHARED | MAP_ANONYMOUS, -1, 0) == MAP_FAILED, zero < 0,
         mmap(0, 4096, PROT_READ, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0) != MAP_FAILED);
}`;
  for (const language of ['c', 'cpp'] as const) {
    const run = await execute(program, { ...LIMITS, language });
    expect([run.stdout, run.stderr]).toEqual(['1 1 1 1\n', '']);
  }
});

test.describe('languages in the platform', () => {
  test('every language the executioner knows is tested here', () => {
    expect(Object.keys(PROGRAMS).sort()).toEqual(Object.keys(LANGUAGES.runtimes).sort());
  });

  test.describe('the code the editor adds around a solution', () => {
    const problem = { testCases: [{ input: '{"a": 19, "b": 23}', output: '42' }] };
    const solutions = {
      cpp: 'int solve(int a, int b) { return a + b; }',
      csharp:
        'static object? Solve(JsonElement a, JsonElement b) { return a.GetInt32() + b.GetInt32(); }',
      java: 'static String solve(String input) { return "" + (19 + 23); }',
      javascript: 'function solve(a, b) { return a + b; }',
      python: 'def solve(a, b):\n    return a + b',
    };
    for (const [language, code] of Object.entries(solutions) as [Language, string][]) {
      test(`runs in ${language}`, async () => {
        skipWithoutImage(language);
        const program = getScaffold(language, problem).compose(code);
        const run = await execute(program, { ...LIMITS, language }, {}, problem.testCases[0].input);
        expect([run.stdout.trim(), run.stderr, run.ok]).toEqual(['42', '', true]);
      });
    }
    for (const language of ['c', 'go', 'rust', 'sql', 'typescript', 'zig'] as const) {
      test(`is a program that runs in ${language}`, async () => {
        skipWithoutImage(language);
        const run = await execute(getScaffold(language, problem).visible, { ...LIMITS, language });
        expect([run.stderr, run.ok]).toEqual(['', true]);
      });
    }
    test('is left out for complete programs', () => {
      const programs = {
        csharp: [
          PROGRAMS.csharp.sum,
          'Console.WriteLine(Solve(Console.ReadLine()!)); int Solve(string s) => s.Length;',
          'Console.WriteLine(Solve()); int Solve() => 42;',
          'class P { static void Main() { } }',
        ],
        java: [PROGRAMS.java.sum, 'void main() { IO.println(solve()); } int solve() { return 1; }'],
      };
      for (const [language, codes] of Object.entries(programs)) {
        for (const code of codes) expect(getScaffold(language, problem).compose(code)).toBe(code);
      }
    });
  });

  test.describe('interactive problems', () => {
    const interactorSource = fs.readFileSync(
      path.resolve(
        import.meta.dirname,
        '../../../senatus/seed/interactive/binary-search.interactor.cpp',
      ),
      'utf8',
    );
    const solutions = {
      c: '#include <stdio.h>\n#include <string.h>\nint main(void){long lo=1,hi;char r[20];scanf("%ld",&hi);for(;;){long m=(lo+hi)/2;printf("%ld\\n",m);fflush(stdout);scanf("%19s",r);if(!strcmp(r,"FOUND"))return 0;if(!strcmp(r,"HIGHER"))lo=m+1;else hi=m-1;}}',
      go: 'package main\nimport "fmt"\nfunc main() { lo, hi := 1, 0; fmt.Scan(&hi); for { m := (lo + hi) / 2; fmt.Println(m); var r string; fmt.Scan(&r); if r == "FOUND" { return }; if r == "HIGHER" { lo = m + 1 } else { hi = m - 1 } } }',
      javascript:
        'const lines = require("readline").createInterface({ input: process.stdin }); let lo = 1, hi = 0, m; const ask = () => { m = Math.floor((lo + hi) / 2); console.log(m); }; lines.on("line", (r) => { if (!hi) { hi = +r; return ask(); } if (r === "FOUND") return lines.close(); if (r === "HIGHER") lo = m + 1; else hi = m - 1; ask(); });',
      rust: 'use std::io::*; fn line() -> String { let mut s = String::new(); stdin().read_line(&mut s).unwrap(); s.trim().to_string() } fn main() { let (mut lo, mut hi) = (1i64, line().parse::<i64>().unwrap()); loop { let m = (lo + hi) / 2; println!("{}", m); stdout().flush().unwrap(); match line().as_str() { "FOUND" => return, "HIGHER" => lo = m + 1, _ => hi = m - 1 } } }',
      zig: `const std = @import("std");
const linux = std.os.linux;
var buffer: [100]u8 = undefined;
fn line() []u8 {
    var n: usize = 0;
    while (linux.read(0, buffer[n..].ptr, 1) == 1) : (n += 1) if (buffer[n] == 10) break;
    return buffer[0..n];
}
pub fn main() !void {
    var lo: i64 = 1;
    var hi = try std.fmt.parseInt(i64, line(), 10);
    while (true) {
        const m = @divTrunc(lo + hi, 2);
        var output: [30]u8 = undefined;
        const text = try std.fmt.bufPrint(&output, "{d}\\n", .{m});
        _ = linux.write(1, text.ptr, text.len);
        const r = line();
        if (std.mem.eql(u8, r, "FOUND")) return;
        if (std.mem.eql(u8, r, "HIGHER")) { lo = m + 1; } else { hi = m - 1; }
    }
}`,
      python:
        'lo, hi = 1, int(input())\nwhile True:\n    m = (lo + hi) // 2\n    print(m, flush=True)\n    r = input()\n    if r == "FOUND": break\n    if r == "HIGHER": lo = m + 1\n    else: hi = m - 1',
      java: 'import java.util.*; class Program { public static void main(String[] x) { Scanner s = new Scanner(System.in); int lo = 1, hi = s.nextInt(); while (true) { int m = (lo + hi) / 2; System.out.println(m); String r = s.next(); if (r.equals("FOUND")) return; if (r.equals("HIGHER")) lo = m + 1; else hi = m - 1; } } }',
      csharp:
        'int lo = 1, hi = int.Parse(Console.ReadLine()!); while (true) { int m = (lo + hi) / 2; Console.WriteLine(m); var r = Console.ReadLine(); if (r == "FOUND") return; if (r == "HIGHER") lo = m + 1; else hi = m - 1; }',
    };
    for (const [language, code] of Object.entries(solutions) as [Language, string][]) {
      test(`can be solved in ${language}, and say when the memory ran out`, async () => {
        skipWithoutImage(language);
        const request = { ...LIMITS, language, interactive: '1', interactorSource } as const;
        const [solved, memory] = await Promise.all([
          execute(code, request, {}, '1000000\n999999'),
          execute(PROGRAMS[language].memory, { ...request, maxCpuTime: 5 }, {}, '10\n5'),
        ]);
        expect([solved.stdout.trim(), solved.ok], solved.stderr).toEqual(['Accepted', true]);
        expect(memory.ok).toBe(false);
        expect(memory.stderr).toContain('Memory limit exceeded (256MB)');
      });
    }
  });

  test('an SQL problem is judged next to C++ problems', { tag: '@stack' }, async () => {
    skipWithoutImage('sql');
    const admin = await createAdminSession();
    const world = new World(admin.api);
    try {
      const student = await loginUser('student');
      const sql = await world.language({
        name: 'SQL (e2e)',
        codeName: 'sql',
        entrypoint: 'main.sql',
      });
      const eventId = await world.liveEvent('sql', await world.language());
      const table = (rows: string) => `CREATE TABLE t(a INTEGER);\nINSERT INTO t VALUES ${rows};`;
      const problemId = await world.problem({
        title: 'Largest first',
        eventId,
        languages: [sql],
        tests: [
          { input: table('(1), (3), (2)'), output: '3\n2\n1' },
          { input: table('(5), (NULL)'), output: '5\nNULL', hidden: true },
        ],
      });
      await world.register('student', eventId);
      const passed = async (code: string) =>
        (await submitAndWait(student.api, problemId, sql, code)).executions
          .map((execution) => execution.passed)
          .sort();
      expect(await passed('SELECT a FROM t ORDER BY a DESC')).toEqual([true, true]);
      expect(await passed('SELECT 3 UNION SELECT 2 UNION SELECT 1 ORDER BY 1 DESC')).toEqual([
        false,
        true,
      ]);
      expect(await passed('SELECT a FROM t')).toEqual([false, true]);
    } finally {
      await world.dispose();
      await admin.dispose();
    }
  });

  test(
    'a submission in another language goes through the queue and is scored',
    { tag: '@stack' },
    async () => {
      skipWithoutImage('python');
      const admin = await createAdminSession();
      const world = new World(admin.api);
      try {
        const student = await loginUser('student');
        const languageId = await world.language({
          name: 'Python (e2e)',
          codeName: 'python',
          entrypoint: 'main.py',
        });
        const eventId = await world.liveEvent('python', languageId);
        const problemId = await world.problem({
          title: 'Sum in Python',
          eventId,
          tests: [{ input: '19 23', output: '42' }],
        });
        await world.register('student', eventId);
        const { sum } = PROGRAMS.python;
        const run = await submitAndWait(student.api, problemId, languageId, sum);
        expect(run.executions.map((execution) => execution.passed)).toEqual([true]);
      } finally {
        await world.dispose();
        await admin.dispose();
      }
    },
  );
});
