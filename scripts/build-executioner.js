/**
 * Builds the executioner for this machine into executioner/bin. Uses the local Go if there is one, otherwise the Go
 * image, so Go does not have to be installed. With --run it is also started.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const GO_IMAGE = 'golang:1.27-alpine';
const executioner = path.resolve(import.meta.dirname, '../executioner');
const isWin = process.platform === 'win32';
const output = `bin/executioner${isWin ? '.exe' : ''}`;
const build = ['build', '-buildvcs=false', '-trimpath', '-o', output, '.'];

const hasGo = spawnSync('go', ['version'], { stdio: 'ignore' }).status === 0;
const { status } = hasGo
  ? spawnSync('go', build, { cwd: executioner, stdio: 'inherit' })
  : spawnSync(
      'docker',
      [
        ...['run', '--rm', '-v', `${executioner}:/src`, '-w', '/src'],
        ...['-v', 'colosseum-go-cache:/go', '-e', 'GOCACHE=/go/cache', '-e', 'CGO_ENABLED=0'],
        ...['-e', `GOOS=${isWin ? 'windows' : process.platform}`],
        ...['-e', `GOARCH=${process.arch === 'x64' ? 'amd64' : process.arch}`],
        ...[GO_IMAGE, 'go', ...build],
      ],
      { stdio: 'inherit' },
    );
if (status !== 0 || !process.argv.includes('--run')) process.exit(status ?? 1);

const run = spawnSync(path.join(executioner, output), { stdio: 'inherit' });
process.exit(run.status ?? 1);
