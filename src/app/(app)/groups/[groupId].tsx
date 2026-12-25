import {router, useLocalSearchParams} from 'expo-router';

import {GroupDetail} from '@/components/groups/group-detail';
import {GroupsScreen} from '@/components/groups/groups-screen';
import {useShell} from '@/components/shell/app-shell';
import {Routes} from '@/constants/routes';

/**
 * One group. On wide screens it is the group tab with this group chosen (list beside it); on
 * phones it is the group's own screen.
 */
export default function GroupRoute() {
  const {groupId} = useLocalSearchParams<{groupId: string}>();
  const {wide} = useShell();
  if (wide) return <GroupsScreen initialGroupId={groupId} />;
  return (
    <GroupDetail
      key={groupId}
      groupId={groupId}
      standalone
      onSelectGroup={next =>
        next
          ? router.replace(Routes.groupManage(next))
          : router.replace(Routes.groups)
      }
      onChanged={() => {}}
    />
  );
}
