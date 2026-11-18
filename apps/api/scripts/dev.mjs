// 本地开发：先完整编译一次，再同时运行 TypeScript 增量编译和 Node 自动重启。
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tsc = fileURLToPath(import.meta.resolve('typescript/bin/tsc'));
const node = process.execPath;

const generate = spawnSync('pnpm', ['exec', 'prisma', 'generate'], {
  stdio: 'inherit',
  shell: true,
});
if (generate.status !== 0) process.exit(generate.status ?? 1);

const initial = spawnSync(node, [tsc, '-p', 'tsconfig.build.json'], { stdio: 'inherit' });
if (initial.status !== 0) process.exit(initial.status ?? 1);

const children = [
  spawn(node, [tsc, '-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput'], {
    stdio: 'inherit',
  }),
  spawn(node, ['--watch', '--enable-source-maps', 'dist/main.js'], { stdio: 'inherit' }),
];

const stop = () => {
  for (const child of children) child.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
