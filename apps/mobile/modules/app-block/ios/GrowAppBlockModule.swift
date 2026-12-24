import ExpoModulesCore
import ManagedSettings

/// `react-native-device-activity` shields every website together with every app. For Deep Work
/// the user chooses apps: a browser they allowed has to work, and a browser they did not allow
/// is shielded as an app anyway. This removes only the website shield. It uses the same default
/// store as the package, so ending the block there still clears everything.
public class GrowAppBlockModule: Module {
  public func definition() -> ModuleDefinition {
    Name("GrowAppBlock")

    Function("allowWebsites") {
      let store = ManagedSettingsStore()
      store.shield.webDomainCategories = nil
      store.shield.webDomains = nil
    }
  }
}
