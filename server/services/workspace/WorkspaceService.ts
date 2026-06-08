import { spawn } from 'node:child_process';

export class WorkspaceService {
  async pickFolder(): Promise<string> {
    if (process.platform === 'win32') {
      return this.pickWindowsFolder();
    }
    if (process.platform === 'darwin') {
      return this.pickMacFolder();
    }
    return this.pickLinuxFolder();
  }

  private pickMacFolder(): Promise<string> {
    const script = 'POSIX path of (choose folder with prompt "Select workspace folder")';
    return this.spawnPicker('osascript', ['-e', script]);
  }

  private pickWindowsFolder(): Promise<string> {
    const script = [
      'Add-Type -AssemblyName System.Windows.Forms',
      '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
      '$dialog.Description = "Select workspace folder"',
      'if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { $dialog.SelectedPath } else { exit 1 }'
    ].join('; ');
    return this.spawnPicker('powershell.exe', ['-NoProfile', '-STA', '-Command', script]);
  }

  private pickLinuxFolder(): Promise<string> {
    return this.spawnPicker('zenity', ['--file-selection', '--directory', '--title=Select workspace folder']);
  }

  private spawnPicker(command: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, args, { shell: false });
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
          reject(new Error(stderr || 'Folder selection was cancelled'));
          return;
        }
        resolve(stdout.trim());
      });
    });
  }
}
