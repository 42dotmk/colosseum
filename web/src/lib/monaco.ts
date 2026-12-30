import { Editor, loader } from '@monaco-editor/react';
import { devDependencies } from '../../package.json';

// The editor is loaded from the CDN. Without this it would be the version that @monaco-editor/loader was made for,
// not the one our types and the security updates are about.
const version = devDependencies['monaco-editor'];
loader.config({
  paths: { vs: `https://cdn.jsdelivr.net/npm/monaco-editor@${version}/min/vs` },
});

export { Editor };
