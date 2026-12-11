const dedicatedProject = 'galo-routine-spark';

export function isValidDemoUid(uid) {
  return typeof uid === 'string' && uid.length >= 1 && uid.length <= 128
    && !uid.includes('/') && uid !== '.' && uid !== '..' && !/^__.*__$/.test(uid);
}

function validEmulatorHost(value) {
  const match = /^(?:[a-z0-9.-]+|\[[0-9a-f:.]+\]):([0-9]{1,5})$/i.exec(value);
  return match && Number(match[1]) > 0 && Number(match[1]) <= 65535;
}

export function validateDemoTarget(project, uid) {
  if (!isValidDemoUid(uid) || /[\s\u0000-\u001f\u007f]/u.test(uid)) {
    throw new Error('Pass a valid Firebase UID.');
  }
  const demoProject = typeof project === 'string' && /^demo-[a-z0-9-]{0,24}[a-z0-9]$/.test(project);
  if (!demoProject && project !== dedicatedProject) {
    throw new Error(`Use the dedicated ${dedicatedProject} project or a demo-* emulator project.`);
  }

  const { FIREBASE_AUTH_EMULATOR_HOST: authHost, FIRESTORE_EMULATOR_HOST: firestoreHost } = process.env;
  if (demoProject && (!validEmulatorHost(authHost) || !validEmulatorHost(firestoreHost))) {
    throw new Error('Set both Auth and Firestore emulator hosts as host:port for a demo-* project.');
  }
  if (!demoProject && (authHost || firestoreHost)) {
    throw new Error('Clear both Auth and Firestore emulator hosts for the dedicated Spark project.');
  }
  if (demoProject && [process.env.GCLOUD_PROJECT, process.env.GOOGLE_CLOUD_PROJECT]
    .some((configuredProject) => configuredProject && configuredProject !== project)) {
    throw new Error('The explicit demo project must match the emulator environment project.');
  }
}
