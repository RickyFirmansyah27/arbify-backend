import { spawn } from 'child_process';
import { globSync } from 'fs';

const testFiles = globSync('test/**/*.test.js');
console.log(`Found ${testFiles.length} test files to execute...\n`);

let failedCount = 0;
let passedCount = 0;

async function runTest(file) {
  return new Promise((res) => {
    const start = Date.now();
    const p = spawn('node', ['--env-file=.env.test', '--test', file], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: true
    });

    let stdoutData = '';
    let stderrData = '';

    p.stdout.on('data', (data) => {
      const str = data.toString();
      stdoutData += str;
      process.stdout.write(data);
    });

    p.stderr.on('data', (data) => {
      const str = data.toString();
      stderrData += str;
      process.stderr.write(data);
    });

    // Force kill if it hangs after all tests are done
    let forceKillTimeout = null;

    const checkCompletion = () => {
      // If we see "pass" or "suite completed" pattern in stdout
      if (stdoutData.includes('tests ') && stdoutData.includes('suites ')) {
        if (!forceKillTimeout) {
          forceKillTimeout = setTimeout(() => {
            p.kill('SIGKILL');
          }, 1500); // Give 1.5 seconds to exit gracefully, then kill
        }
      }
    };

    p.stdout.on('data', checkCompletion);

    p.on('close', (code) => {
      if (forceKillTimeout) clearTimeout(forceKillTimeout);
      const duration = Date.now() - start;
      
      // If it was force killed but we saw all tests passed, we count it as pass!
      const isActuallyPassed = code === 0 || (code === null && stdoutData.includes('fail 0') && !stdoutData.includes('not ok'));
      
      if (isActuallyPassed) {
        console.log(`\n[PASS] ${file} (${duration}ms)`);
        passedCount++;
      } else {
        console.log(`\n[FAIL] ${file} exited with code ${code} (${duration}ms)`);
        failedCount++;
      }
      res();
    });
  });
}

async function main() {
  const startAll = Date.now();
  for (const file of testFiles) {
    await runTest(file);
  }
  const totalDuration = Date.now() - startAll;
  console.log(`\n=== Test Summary ===`);
  console.log(`Total duration: ${(totalDuration/1000).toFixed(2)}s`);
  console.log(`Passed files: ${passedCount}`);
  console.log(`Failed files: ${failedCount}`);
  process.exit(failedCount > 0 ? 1 : 0);
}

main();
