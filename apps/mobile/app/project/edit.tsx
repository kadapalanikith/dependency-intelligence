import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api, errorMessage, useSession } from '@/session';
import { Button, FormError, Input, Load, Screen, Text } from '@/ui';

/** Creates a project, or edits the one named by `id`. */
export default function ProjectEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { orgId } = useSession();
  const q = useQuery({ queryKey: ['project', orgId, id], queryFn: () => api.projects.get(orgId, id!), enabled: !!orgId && !!id });
  if (!id) return <Screen avoidKeyboard band={<Text v="title">Create a project</Text>}><Form name="" description="" /></Screen>;
  return <Screen avoidKeyboard band={<Text v="title">Edit project</Text>}><Load q={q}>{(p) => <Form id={id} name={p.name} description={p.description ?? ''} />}</Load></Screen>;
}

function Form({ id, ...initial }: { id?: string; name: string; description: string }) {
  const { orgId } = useSession();
  const qc = useQueryClient();
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  useEffect(() => setName(initial.name), [initial.name]);
  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), description: description.trim() || null };
      return id ? api.projects.update(orgId, id, body) : api.projects.create(orgId, { name: body.name, description: body.description ?? undefined });
    },
    onSuccess: (p) => {
      for (const k of ['projects', 'project', 'overview', 'risk']) void qc.invalidateQueries({ queryKey: [k, orgId] });
      if (id) router.back();
      else router.replace(`/project/${p.id}`);
    },
  });
  return (
    <View style={{ gap: 16, maxWidth: 560, width: '100%' }}>
      <Input label="Name" value={name} onChangeText={setName} maxLength={80} />
      <Input label="Description" value={description} onChangeText={setDescription} multiline maxLength={500} style={{ minHeight: 88, paddingTop: 12, textAlignVertical: 'top' }} />
      <FormError>{save.isError ? errorMessage(save.error) : null}</FormError>
      <Button title={id ? 'Save changes' : 'Create project'} busy={save.isPending} disabled={name.trim().length < 2} onPress={() => save.mutate()} />
    </View>
  );
}
