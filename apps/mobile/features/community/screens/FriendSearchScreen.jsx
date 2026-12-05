import { useCallback } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ToolStateCard from '../../../components/ui/ToolStateCard';
import { COLORS } from '../../../constants/colors';
import { s } from '../../../constants/layout';
import CommunityTopBar from '../components/CommunityTopBar';
import ErrorBanner from '../components/ErrorBanner';
import PillButton from '../components/PillButton';
import UserRow from '../components/UserRow';
import { useRelationshipActions } from '../hooks/useRelationshipActions';
import { useUserSearch } from '../hooks/useUserSearch';
import { communityStyles as styles } from '../styles/communityStyles';
import { applyRelationshipResult, getRelationshipAction } from '../utils/relationshipActions';

export default function FriendSearchScreen() {
  const search = useUserSearch();
  const actions = useRelationshipActions();

  const handleAction = useCallback(async (user) => {
    const action = getRelationshipAction(user.relationship);
    if (action.disabled) return;

    const target = action.key === 'add' ? { userId: user.id } : { requestId: user.friendshipId };
    const result = await actions.run(action.key, target);
    if (result) {
      search.updateResult(user.id, (current) => applyRelationshipResult(current, action.key, result));
    }
  }, [actions, search]);

  const renderItem = useCallback(({ item }) => {
    const action = getRelationshipAction(item.relationship);
    const busy = actions.busyIds.has(item.id) || (item.friendshipId && actions.busyIds.has(item.friendshipId));

    return (
      <UserRow
        user={item}
        onPress={() => router.push(`/user/${item.id}`)}
        right={(
          <PillButton
            label={action.label}
            icon={action.icon}
            busy={Boolean(busy)}
            disabled={action.disabled}
            variant={action.key === 'cancel' || action.disabled ? 'secondary' : 'primary'}
            onPress={() => handleAction(item)}
          />
        )}
      />
    );
  }, [actions.busyIds, handleAction]);

  const showEmpty = !search.loading && !search.error && search.searchedQuery && search.results.length === 0;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <CommunityTopBar backLabel="Community" onBack={() => router.back()} />
      <FlatList
        data={search.results}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
        ListHeaderComponent={(
          <View>
            <View style={styles.header}>
              <Text style={styles.title}>FREUNDE FINDEN</Text>
              <Text style={styles.subtitle}>Gib mindestens 3 Zeichen eines Grow-Benutzernamens ein.</Text>
            </View>
            <View style={styles.inputWrap}>
              <Ionicons name="search" size={s(18)} color={COLORS.textDim} />
              <TextInput
                value={search.query}
                onChangeText={search.setQuery}
                placeholder="@benutzername"
                placeholderTextColor={COLORS.textFaint}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                maxLength={31}
                returnKeyType="search"
                style={styles.input}
                accessibilityLabel="Benutzername suchen"
              />
              {search.loading ? <ActivityIndicator size="small" color={COLORS.gold} /> : null}
            </View>
            {search.hint ? <Text style={styles.hint}>{search.hint}</Text> : null}
            <ErrorBanner message={search.error || actions.error} onDismiss={actions.error ? () => actions.setError(null) : undefined} />
          </View>
        )}
        ListEmptyComponent={showEmpty ? (
          <ToolStateCard
            icon="search-outline"
            title="Niemand gefunden"
            subtitle={`Kein Benutzername beginnt mit „${search.searchedQuery}“.`}
          />
        ) : null}
      />
    </SafeAreaView>
  );
}
