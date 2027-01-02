export type LanguageServer = {
  command: string[];
  /** The name of the file in the editor. It decides what the server takes it for */
  file: string;
  /** What one editor needs, in MB. Measured with small programs, several editors at once */
  memory: number;
  /** Written next to the file: how the judge compiles it */
  project?: Record<string, string>;
  /** Given to the server when it starts and when it asks for its settings */
  settings?: Record<string, unknown>;
  /** Codes of errors that are none for the judge */
  ignored?: string[];
};

const CLANGD = [
  'clangd',
  // One small file per server: no index, few threads, and nothing left in /tmp when it is killed
  '--background-index=false',
  '-j=2',
  '--pch-storage=memory',
  '--clang-tidy=false',
  '--header-insertion=never',
  '--log=error',
];

// Starter code includes what many solutions need
const CLANGD_CONFIG = 'Diagnostics:\n  UnusedIncludes: None\n';

const GLOBAL_USINGS = [
  'System',
  'System.Collections.Generic',
  'System.IO',
  'System.Linq',
  'System.Net.Http',
  'System.Threading',
  'System.Threading.Tasks',
];

/** By the code name of the language. The versions and options are those of `executioner/runtimes/languages` */
export const LANGUAGES: Record<string, LanguageServer> = {
  c: {
    command: CLANGD,
    file: 'main.c',
    memory: 125,
    project: { 'compile_flags.txt': '-std=gnu23', '.clangd': CLANGD_CONFIG },
  },
  cpp: {
    command: CLANGD,
    file: 'main.cpp',
    memory: 125,
    project: { 'compile_flags.txt': '-std=gnu++20', '.clangd': CLANGD_CONFIG },
  },
  csharp: {
    command: ['csharp-ls'],
    file: 'main.cs',
    memory: 200,
    project: {
      'GlobalUsings.cs': GLOBAL_USINGS.map((name) => `global using ${name};\n`).join(''),
      'main.csproj': `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0</TargetFramework>
    <Nullable>enable</Nullable>
    <AllowUnsafeBlocks>true</AllowUnsafeBlocks>
  </PropertyGroup>
</Project>
`,
    },
  },
  go: {
    command: ['gopls'],
    file: 'main.go',
    memory: 320,
    project: { 'go.mod': 'module main\n\ngo 1.27\n' },
  },
  java: {
    command: [
      'jdtls',
      ...['-Xmx384m', '-Xms64m', '-XX:+UseSerialGC', '-XX:TieredStopAtLevel=1'].map(
        (option) => `--jvm-arg=${option}`,
      ),
      ...['-configuration', '../configuration', '-data', '../data'],
    ],
    file: 'Program.java',
    memory: 550,
    // Without a project it only looks at the syntax
    project: {
      '.project': `<projectDescription>
  <name>solution</name>
  <buildSpec>
    <buildCommand><name>org.eclipse.jdt.core.javabuilder</name></buildCommand>
  </buildSpec>
  <natures><nature>org.eclipse.jdt.core.javanature</nature></natures>
</projectDescription>
`,
      '.classpath': `<classpath>
  <classpathentry kind="src" path=""/>
  <classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>
  <classpathentry kind="output" path=".classes"/>
</classpath>
`,
    },
    settings: {
      settings: { java: { import: { gradle: { enabled: false }, maven: { enabled: false } } } },
    },
    // A public class needs a file of its name. The judge names the file after it
    ignored: ['16777541'],
  },
  python: {
    command: ['node_modules/.bin/pyright-langserver', '--stdio'],
    file: 'main.py',
    memory: 110,
    // Undefined names and broken syntax, but no complaints about missing types
    settings: { python: { analysis: { typeCheckingMode: 'off' } } },
  },
  rust: {
    command: ['rust-analyzer'],
    file: 'main.rs',
    memory: 900,
    project: {
      'Cargo.toml':
        '[package]\nname = "solution"\nedition = "2021"\n[[bin]]\nname = "solution"\npath = "main.rs"\n',
    },
    settings: {
      checkOnSave: false,
      cachePriming: { enable: false },
      // Unknown names are among these
      diagnostics: { experimental: { enable: true } },
    },
  },
  zig: { command: ['zls'], file: 'main.zig', memory: 110 },
};
