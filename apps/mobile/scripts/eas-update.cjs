#!/usr/bin/env node
/**
 * Safe OTA update for a build profile.
 *
 * `eas update` builds the JS bundle locally and does NOT read the `env` block of a build
 * profile in eas.json. Without this script an update for e.g. the community test build would
 * be bundled with the local .env (production API, community flag off) and silently break it.
 *
 * Usage (from apps/mobile):
 *   npm run update:community -- "Kurze Beschreibung"
 *   node scripts/eas-update.cjs <build-profile> "<message>" [--platform ios] [--dry-run]
 *
 * The profile's EXPO_PUBLIC_* values override the local .env (Expo never overwrites variables
 * that are already set in the process environment); everything else (e.g. Supabase keys) still
 * comes from the local .env exactly as for normal updates.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function readEasConfig(mobileRoot = path.resolve(__dirname, '..')) {
  return JSON.parse(fs.readFileSync(path.join(mobileRoot, 'eas.json'), 'utf8'));
}

const REQUIRED_LOCAL_ENV = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'];
// EXPO_PUBLIC_USE_RN_FETCH=1 keeps React Native's fetch instead of expo/fetch (default since SDK 56).
const BUNDLER_FLAGS = new Set(['EXPO_PUBLIC_USE_RN_FETCH']);
const ENV_FILES = ['.env', '.env.local', '.env.production', '.env.production.local'];

/** Keys that are neither in the process environment nor in a local .env file. */
function findMissingLocalEnv(mobileRoot, processEnv = process.env, required = REQUIRED_LOCAL_ENV) {
  const defined = new Set(Object.keys(processEnv).filter((key) => processEnv[key]));
  for (const file of ENV_FILES) {
    const fullPath = path.join(mobileRoot, file);
    if (!fs.existsSync(fullPath)) continue;
    for (const line of fs.readFileSync(fullPath, 'utf8').split(/\r?\n/)) {
      const match = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.+?)\s*$/.exec(line);
      if (match && match[2] && match[2] !== '""' && match[2] !== "''") defined.add(match[1]);
    }
  }
  return required.filter((key) => !defined.has(key));
}

function buildUpdateCommand(easConfig, profileName, message, extraArgs = []) {
  const profile = easConfig?.build?.[profileName];
  if (!profile) throw new Error(`Build profile "${profileName}" not found in eas.json.`);
  if (!profile.channel) throw new Error(`Build profile "${profileName}" has no channel.`);
  if (typeof message !== 'string' || !message.trim()) throw new Error('Please pass an update message.');

  const publicEnv = Object.fromEntries(
    Object.entries(profile.env ?? {}).filter(([key]) => key.startsWith('EXPO_PUBLIC_')),
  );
  // Bundler switches (same value in every profile) are forwarded but do not count as the profile's
  // own app configuration, so they never stop a profile from bundling with its EAS environment.
  const ownConfigKeys = Object.keys(publicEnv).filter((key) => !BUNDLER_FLAGS.has(key));

  return {
    channel: profile.channel,
    env: publicEnv,
    args: [
      'update', '--channel', profile.channel,
      // Profiles without own EXPO_PUBLIC values read them from their EAS environment (e.g. beta →
      // production); the update must be bundled with that environment too, not the local .env.
      // Profiles with own values (community-testflight) keep passing them via the process env.
      ...(profile.environment && ownConfigKeys.length === 0 ? ['--environment', profile.environment] : []),
      '--message', message.trim(), ...extraArgs,
    ],
  };
}

/**
 * On Windows `eas` is a .cmd shim and has to run through the shell, which joins the arguments
 * without quoting: a message like "Fix share sheet" or "Drag & Drop" would be split into several
 * arguments or commands. Quote every argument for cmd.exe there; elsewhere pass them unchanged.
 */
function shellArgs(args, platform = process.platform) {
  if (platform !== 'win32') return args;
  return args.map((arg) => `"${String(arg).replace(/"/g, '\\"')}"`);
}

function main(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--dry-run');
  const rest = argv.filter((arg) => arg !== '--dry-run');
  const [profileName, message, ...extraArgs] = rest;
  const command = buildUpdateCommand(readEasConfig(), profileName, message, extraArgs);
  const missing = findMissingLocalEnv(path.resolve(__dirname, '..'), { ...process.env, ...command.env });
  if (missing.length) {
    // Without these the update would ship an app that cannot log in.
    console.error(`Abbruch: ${missing.join(', ')} fehlt in apps/mobile/.env – dort eintragen und erneut starten.`);
    return 1;
  }

  console.log(`OTA update for build profile "${profileName}" → channel "${command.channel}"`);
  for (const [key, value] of Object.entries(command.env)) console.log(`  ${key}=${value}`);
  if (dryRun) {
    console.log(`Dry run: eas ${command.args.join(' ')}`);
    return 0;
  }

  const result = spawnSync('eas', shellArgs(command.args), {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...command.env },
  });
  if (result.error) {
    console.error(`Could not start eas: ${result.error.message}`);
    return 1;
  }
  if (result.status !== 0) return result.status ?? 1;
  uploadSentrySourcemaps(path.resolve(__dirname, '..'));
  return 0;
}

/**
 * Sends the update's source maps to Sentry so crash reports show real file/line numbers. Needs
 * SENTRY_AUTH_TOKEN in the environment or apps/mobile/.env.local (never commit it). A missing
 * token or a failed upload only prints a hint: the update itself is already published.
 */
function uploadSentrySourcemaps(mobileRoot, {
  env = process.env,
  spawn = spawnSync,
  platform = process.platform,
  resolveCli = resolveSentryCliBinary,
} = {}) {
  if (findMissingLocalEnv(mobileRoot, env, ['SENTRY_AUTH_TOKEN']).length) {
    console.log('Sentry: SENTRY_AUTH_TOKEN fehlt (apps/mobile/.env.local) – Source Maps nicht hochgeladen.');
    return false;
  }
  // sentry-expo-upload-sourcemaps starts @sentry/cli/bin/sentry-cli, a Node script with a
  // shebang. Windows cannot start that directly (spawnSync ENOENT), so hand it the real binary
  // (sentry-cli.exe) through the SENTRY_CLI_EXECUTABLE override it supports.
  const cliBinary = env.SENTRY_CLI_EXECUTABLE || resolveCli(mobileRoot);
  const upload = spawn('npx', shellArgs(['sentry-expo-upload-sourcemaps', 'dist'], platform), {
    stdio: 'inherit',
    shell: platform === 'win32',
    cwd: mobileRoot,
    env: cliBinary ? { ...env, SENTRY_CLI_EXECUTABLE: cliBinary } : env,
  });
  if (upload.error || upload.status !== 0) {
    console.log('Sentry: Source Maps konnten nicht hochgeladen werden. Das Update ist trotzdem live.');
    return false;
  }
  return true;
}

/** Path of the platform's sentry-cli binary (e.g. sentry-cli.exe on Windows), or null. */
function resolveSentryCliBinary(mobileRoot) {
  try {
    const helper = require.resolve('@sentry/cli/js/helper', { paths: [mobileRoot, __dirname] });
    const binary = require(helper).getPath();
    return binary && fs.existsSync(binary) ? binary : null;
  } catch {
    return null;
  }
}

if (require.main === module) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { buildUpdateCommand, findMissingLocalEnv, readEasConfig, resolveSentryCliBinary, shellArgs, uploadSentrySourcemaps };
