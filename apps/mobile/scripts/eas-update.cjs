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

function buildUpdateCommand(easConfig, profileName, message, extraArgs = []) {
  const profile = easConfig?.build?.[profileName];
  if (!profile) throw new Error(`Build profile "${profileName}" not found in eas.json.`);
  if (!profile.channel) throw new Error(`Build profile "${profileName}" has no channel.`);
  if (typeof message !== 'string' || !message.trim()) throw new Error('Please pass an update message.');

  const publicEnv = Object.fromEntries(
    Object.entries(profile.env ?? {}).filter(([key]) => key.startsWith('EXPO_PUBLIC_')),
  );

  return {
    channel: profile.channel,
    env: publicEnv,
    args: ['update', '--channel', profile.channel, '--message', message.trim(), ...extraArgs],
  };
}

function main(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--dry-run');
  const rest = argv.filter((arg) => arg !== '--dry-run');
  const [profileName, message, ...extraArgs] = rest;
  const command = buildUpdateCommand(readEasConfig(), profileName, message, extraArgs);

  console.log(`OTA update for build profile "${profileName}" → channel "${command.channel}"`);
  for (const [key, value] of Object.entries(command.env)) console.log(`  ${key}=${value}`);
  if (dryRun) {
    console.log(`Dry run: eas ${command.args.join(' ')}`);
    return 0;
  }

  const result = spawnSync('eas', command.args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...command.env },
  });
  if (result.error) {
    console.error(`Could not start eas: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

if (require.main === module) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { buildUpdateCommand, readEasConfig };
