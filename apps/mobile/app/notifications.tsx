import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { appRouteFor } from '@/push';
import { api, useSession } from '@/session';
import { ago, Band, Button, Empty, ListScreen, plural, Row, Text, useTheme } from '@/ui';

export default function NotificationsScreen() {
  const t = useTheme();
  const qc = useQueryClient();
  const { orgId } = useSession();
  const q = useInfiniteQuery({
    queryKey: ['notifications-m', orgId],
    queryFn: ({ pageParam }) => api.notifications.list(orgId, { page: pageParam, pageSize: 30 }),
    initialPageParam: 1,
    getNextPageParam: (l) => (l.page * l.pageSize < l.total ? l.page + 1 : undefined),
    enabled: !!orgId,
  });
  const done = () => {
    void qc.invalidateQueries({ queryKey: ['notifications-m', orgId] });
    void qc.invalidateQueries({ queryKey: ['notifications-unread', orgId] });
  };
  const read = useMutation({ mutationFn: (id: string) => api.notifications.markRead(orgId, id), onSuccess: done });
  const all = useMutation({ mutationFn: () => api.notifications.markAllRead(orgId), onSuccess: done });
  const unread = q.data?.pages.flatMap((p) => p.items).filter((n) => !n.readAt).length ?? 0;
  return (
    <ListScreen
      q={q}
      keyOf={(n) => n.id}
      head={
        <Band>
          <Text v="title">{!q.data ? 'Notifications' : unread ? `${plural(unread, 'unread notification')}` : 'Nothing unread'}</Text>
          {unread ? <Button title="Mark all read" variant="secondary" style={{ alignSelf: 'flex-start', marginTop: 12 }} busy={all.isPending} onPress={() => all.mutate()} /> : null}
        </Band>
      }
      empty={<Empty clear title="No notifications" body="Outages, recoveries and critical advisories that reach your projects appear here." />}
      render={(n) => {
        const route = appRouteFor(n.link);
        return (
          <Row
            title={n.title}
            sub={`${n.body}\n${ago(n.createdAt)}${n.readAt ? '' : ', unread'}`}
            left={<View style={{ width: 8, height: 8, backgroundColor: n.readAt ? 'transparent' : t.accent }} />}
            onPress={route || !n.readAt ? () => { if (!n.readAt) read.mutate(n.id); if (route) router.push(route as never); } : undefined}
          />
        );
      }}
    />
  );
}
