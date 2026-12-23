const fs = require('fs');
const path = require('path');
const { withFinalizedMod } = require('expo/config-plugins');

const EXTENSIONS = ['ActivityMonitorExtension', 'ShieldAction', 'ShieldConfiguration'];

/**
 * react-native-device-activity legt seine Erweiterungen mit iOS 18 als Minimum an. Auf älteren
 * iPhones liefen sie dann nicht, und eine Deep-Work-Sperre würde bei geschlossener App nicht
 * enden. Sie bekommen deshalb dasselbe Minimum wie die App.
 */
function setExtensionDeploymentTarget(projectSource, deploymentTarget) {
  let changed = 0;
  const result = projectSource.replace(/buildSettings = \{[\s\S]*?\n\t\t\t\};/g, (block) => {
    const isExtension = EXTENSIONS.some((name) => block.includes(`targets/${name}/Info.plist`));
    if (!isExtension) return block;
    changed += 1;
    return block.replace(/IPHONEOS_DEPLOYMENT_TARGET = [^;]+;/, `IPHONEOS_DEPLOYMENT_TARGET = ${deploymentTarget};`);
  });
  return { result, changed };
}

function withScreenTimeExtensionTargets(config, { deploymentTarget }) {
  // Läuft, nachdem alle anderen Plugins das Xcode-Projekt geschrieben haben.
  return withFinalizedMod(config, ['ios', (modConfig) => {
    const root = modConfig.modRequest.platformProjectRoot;
    const project = fs.readdirSync(root).find((name) => name.endsWith('.xcodeproj'));
    const file = path.join(root, project, 'project.pbxproj');
    const { result, changed } = setExtensionDeploymentTarget(fs.readFileSync(file, 'utf8'), deploymentTarget);
    if (changed < EXTENSIONS.length) {
      throw new Error('Screen-Time-Erweiterungen fehlen im Xcode-Projekt.');
    }
    fs.writeFileSync(file, result);
    return modConfig;
  }]);
}

module.exports = withScreenTimeExtensionTargets;
module.exports.setExtensionDeploymentTarget = setExtensionDeploymentTarget;
