import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  FieldLabel,
  FieldError,
  FormField,
  Form,
  Input,
  Select,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  RadioGroup,
  RadioGroupItem,
  Inline,
  Checkbox,
  Icon,
  NumberInput,
} from '@synclab/ui';

const defaults = {
  name: 'Field notes',
  sync: 'both',
  automatic: true,
  density: 'regular',
  logging: false,
  limit: '3',
};
export function ProjectSettingsPreview() {
  const [draft, setDraft] = useState(defaults);
  const [saved, setSaved] = useState(false);
  const [tab, setTab] = useState('general');
  const invalid = !draft.name.trim();
  const update = (patch: Partial<typeof defaults>) => {
    setSaved(false);
    setDraft({ ...draft, ...patch });
  };
  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle className="text-xl">Project settings</CardTitle>
        <CardDescription>Manage your workspace configuration.</CardDescription>
      </CardHeader>
      <Form
        className="flex-1 grid-rows-[1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          if (invalid) {
            setTab('general');
            return;
          }
          setSaved(true);
        }}
      >
        <CardContent>
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList
              variant="underline"
              aria-label="Project settings"
              className="w-full gap-0 [&>button]:px-2"
            >
              <TabsTrigger value="general">General</TabsTrigger>
              <TabsTrigger value="appearance">Appearance</TabsTrigger>
              <TabsTrigger value="advanced">Advanced</TabsTrigger>
            </TabsList>
            <TabsContent value="general" className="space-y-4 pt-2">
              <FormField>
                <FieldLabel htmlFor="preview-name">Project name</FieldLabel>
                <Input
                  id="preview-name"
                  value={draft.name}
                  onChange={(event) => update({ name: event.target.value })}
                  required
                  invalid={invalid}
                  aria-describedby={invalid ? 'preview-error' : undefined}
                />
                {invalid && <FieldError id="preview-error">Enter a project name.</FieldError>}
              </FormField>
              <FormField>
                <FieldLabel htmlFor="preview-mode">Synchronization mode</FieldLabel>
                <Select
                  id="preview-mode"
                  value={draft.sync}
                  onValueChange={(sync) => update({ sync })}
                  options={[
                    { label: 'Bidirectional', value: 'both' },
                    { label: 'Push only', value: 'push' },
                    { label: 'Pull only', value: 'pull' },
                  ]}
                />
              </FormField>
              <div className="flex items-center justify-between gap-4 py-1">
                <FieldLabel htmlFor="preview-auto">Enable automatic synchronization</FieldLabel>
                <Switch
                  id="preview-auto"
                  checked={draft.automatic}
                  onCheckedChange={(automatic) => update({ automatic })}
                />
              </div>
            </TabsContent>
            <TabsContent value="appearance" className="space-y-4 pt-2">
              <RadioGroup
                aria-label="Row spacing"
                value={draft.density}
                onValueChange={(density) => update({ density })}
              >
                {['regular', 'compact'].map((density) => (
                  <Inline key={density} gap={2}>
                    <RadioGroupItem value={density} id={density} />
                    <FieldLabel htmlFor={density} className="capitalize">
                      {density}
                    </FieldLabel>
                  </Inline>
                ))}
              </RadioGroup>
              <div className="divide-y divide-[var(--border)]">
                {['Phone', 'Laptop', 'Tablet'].map((item) => (
                  <div
                    key={item}
                    className={`flex items-center gap-3 text-sm ${draft.density === 'compact' ? 'py-1' : 'py-3'}`}
                  >
                    <Icon name="device" />
                    {item}
                  </div>
                ))}
              </div>
            </TabsContent>
            <TabsContent value="advanced" className="space-y-4 pt-2">
              <Inline gap={2}>
                <Checkbox
                  id="preview-log"
                  checked={draft.logging}
                  onCheckedChange={(checked) => update({ logging: checked === true })}
                />
                <FieldLabel htmlFor="preview-log">Show retry details</FieldLabel>
              </Inline>
              {draft.logging && (
                <FormField>
                  <FieldLabel htmlFor="preview-limit">Retry limit</FieldLabel>
                  <NumberInput
                    id="preview-limit"
                    required
                    min={0}
                    max={10}
                    value={draft.limit}
                    onChange={(event) => update({ limit: event.target.value })}
                  />
                </FormField>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
        <CardFooter className="justify-end">
          <div role="status" className="mr-auto">
            {saved && (
              <Badge icon="check" tone="success">
                Saved locally
              </Badge>
            )}
          </div>
          <Button
            variant="ghost"
            onClick={() => {
              setDraft(defaults);
              setTab('general');
              setSaved(false);
            }}
          >
            Reset
          </Button>
          <Button type="submit">Save changes</Button>
        </CardFooter>
      </Form>
    </Card>
  );
}
