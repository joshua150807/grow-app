import { ALLOWED_APPS_SELECTION_ID } from '../services/deepWorkAppBlock';
import { styles } from '../styles/deepWorkStyles';

/** Unsichtbarer Anker: iOS zeigt darüber die eigene App-Auswahl von Apple. */
export default function AllowedAppsPicker({ onSelectionChange, onClose }) {
  // Erst hier laden: In Builds ohne das native Modul würde schon der Import scheitern.
  const { DeviceActivitySelectionSheetViewPersisted } = require('react-native-device-activity');

  return (
    <DeviceActivitySelectionSheetViewPersisted
      style={styles.appBlockPickerAnchor}
      familyActivitySelectionId={ALLOWED_APPS_SELECTION_ID}
      // Sonst zählt eine gewählte Kategorie nicht als erlaubt.
      includeEntireCategory
      headerText="Diese Apps bleiben während Deep Work offen."
      onSelectionChange={(event) => onSelectionChange(event.nativeEvent.applicationCount ?? 0)}
      onDismissRequest={onClose}
    />
  );
}
