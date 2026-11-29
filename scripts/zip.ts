import { join } from 'node:path';
import { zipSync, type Zippable } from 'fflate';

export async function zipDirectory(directory: string, output: string, prefix = '') {
  const files: Zippable = Object.create(null);
  const paths = [...new Bun.Glob('**/*').scanSync({cwd: directory, onlyFiles: true})].sort();
  for (const path of paths) files[prefix + path] = [new Uint8Array(await Bun.file(join(directory, path)).arrayBuffer()),
    {mtime: new Date(2000, 0, 1)}];
  await Bun.write(output, zipSync(files, {level: 6}));
}
