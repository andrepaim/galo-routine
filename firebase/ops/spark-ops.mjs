import { parseArgs } from 'node:util';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { validateDemoTarget } from '../demo-target.mjs';
import { ensure, OperatorError, privateRead, unseal, writeArchive } from './archive.mjs';
import { capture, cleanup, restore, validateSnapshot } from './household.mjs';

const usage = 'Usage: node firebase/ops/spark-ops.mjs backup | verify FILE | restore FILE [--apply TOKEN] | cleanup [--apply TOKEN]';

async function run() {
  if (process.argv.length === 3 && process.argv[2] === '--help') return { usage };
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { apply: { type: 'string' } } });
  const [command, file] = positionals;
  const needsFile = ['verify', 'restore'].includes(command);
  ensure(['backup', 'verify', 'restore', 'cleanup'].includes(command) && positionals.length === (needsFile ? 2 : 1), usage);
  if (values.apply !== undefined) {
    ensure(['restore', 'cleanup'].includes(command) && /^[a-f0-9]{64}$/.test(values.apply), usage);
  }
  const { GALO_SPARK_PROJECT_ID: project, GALO_SPARK_FAMILY_ID: id,
    GALO_BACKUP_KEY_FILE: keyFile, GALO_BACKUP_DIR: directory } = process.env;
  ensure(project && id && /^[A-Za-z0-9_-]{1,80}$/.test(id), 'Set GALO_SPARK_PROJECT_ID and GALO_SPARK_FAMILY_ID.');
  let snapshot;
  if (needsFile) {
    snapshot = unseal(await privateRead(file), await privateRead(keyFile, true));
    validateSnapshot(snapshot, project, id);
    if (command === 'verify') {
      return { action: command, documents: Object.keys(snapshot.records).length, verified: true };
    }
  }
  try {
    validateDemoTarget(project, id);
  } catch {
    throw new OperatorError('Use the dedicated Spark project with cloud credentials, or a demo project with both local emulators.');
  }
  if (project.startsWith('demo-')) {
    ensure([process.env.FIRESTORE_EMULATOR_HOST, process.env.FIREBASE_AUTH_EMULATOR_HOST]
      .every(value => /^127\.0\.0\.1:\d+$/.test(value)), 'Demo hosts must be local.');
  }
  if (command === 'backup') await privateRead(keyFile, true);
  const app = initializeApp({ projectId: project });
  try {
    const target = { db: getFirestore(app), auth: getAuth(app), id, project };
    if (command === 'backup') {
      const data = await capture(target);
      await writeArchive(directory, keyFile, data);
      return { action: command, documents: Object.keys(data.records).length, verified: true };
    }
    if (command === 'cleanup') return await cleanup(target, values.apply);
    return await restore(target, snapshot, values.apply);
  } finally {
    await deleteApp(app);
  }
}

process.umask(0o077);
try {
  const result = await run();
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(error instanceof OperatorError ? error.message :
    'Operation failed. Check the arguments, file permissions, credentials, database and quota.');
  process.exitCode = 1;
}
