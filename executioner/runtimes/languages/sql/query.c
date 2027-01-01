/*
 * query: runs the input, which creates the tables, and then the query of the participant, in an empty database in memory.
 *
 * Usage: query FILE < input
 *
 * Prints every row on a line, with | between the columns. The sqlite3 program cannot be used instead: it reads either
 * the input or the query, and the sandbox allows no second process that joins them.
 */
#include <sqlite3.h>
#include <stdio.h>
#include <stdlib.h>

static char *read_all(FILE *file) {
  size_t used = 0, size = 1 << 16;
  char *text = malloc(size);
  while (text) {
    used += fread(text + used, 1, size - used - 1, file);
    if (used < size - 1) {
      text[used] = 0;
      return ferror(file) ? NULL : text;
    }
    text = realloc(text, size *= 2);
  }
  return NULL;
}

static int print_row(sqlite3_stmt *row) {
  for (int i = 0; i < sqlite3_column_count(row); i++) {
    if (i > 0) putchar('|');
    const unsigned char *text = sqlite3_column_text(row, i);
    if (text) fwrite(text, 1, sqlite3_column_bytes(row, i), stdout);
    else fputs("NULL", stdout);
  }
  return putchar('\n') == EOF;
}

/* Runs all statements. Only the rows of the participant are printed. */
static int run(sqlite3 *db, const char *sql, int print) {
  while (*sql) {
    sqlite3_stmt *statement;
    if (sqlite3_prepare_v2(db, sql, -1, &statement, &sql) != SQLITE_OK) return 1;
    if (!statement) continue; /* a comment or an empty line */
    int status;
    while ((status = sqlite3_step(statement)) == SQLITE_ROW) {
      if (print && print_row(statement)) return 1;
    }
    if (sqlite3_finalize(statement) != SQLITE_OK) return 1;
  }
  return 0;
}

/* Other databases are files. VACUUM INTO asks for this as well */
static int deny_files(void *unused, int action, const char *a, const char *b, const char *c, const char *d) {
  return action == SQLITE_ATTACH ? SQLITE_DENY : SQLITE_OK;
}

int main(int argc, char **argv) {
  FILE *file = argc > 1 ? fopen(argv[1], "r") : NULL;
  if (!file) {
    fputs("The query cannot be read\n", stderr);
    return 1;
  }
  char *query = read_all(file);
  char *tables = read_all(stdin);
  sqlite3 *db;
  if (!query || !tables || sqlite3_open(":memory:", &db) != SQLITE_OK) {
    fputs("out of memory\n", stderr);
    return 1;
  }
  sqlite3_set_authorizer(db, deny_files, NULL);
  /* "text" is a column as in other databases, so that a misspelled one is an error and not a string */
  sqlite3_db_config(db, SQLITE_DBCONFIG_DQS_DML, 0, NULL);
  sqlite3_db_config(db, SQLITE_DBCONFIG_DQS_DDL, 0, NULL);
  /* There is no place for the temporary file of a large sort */
  sqlite3_exec(db, "PRAGMA temp_store = MEMORY", NULL, NULL, NULL);

  if (run(db, tables, 0)) {
    fprintf(stderr, "The tables of this test case cannot be created. Please tell the organizers.\n%s\n", sqlite3_errmsg(db));
    return 1;
  }
  if (run(db, query, 1)) {
    fprintf(stderr, "%s\n", sqlite3_errmsg(db));
    return 1;
  }
  return fflush(stdout) != 0;
}
