import { spawn } from 'node:child_process';

export class WorkspaceService {
  async pickFolder(): Promise<string> {
    const script = 'POSIX path of (choose folder with prompt "Выберите рабочую папку")';
    return new Promise((resolve, reject) => {
      const child = spawn('osascript', ['-e', script], { shell: false });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(stderr || 'Выбор папки отменён'));
          return;
        }
        resolve(stdout.trim());
      });
    });
  }
}
