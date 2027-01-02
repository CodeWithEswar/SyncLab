import { Panel, PanelHeader, PanelBody, PanelFooter } from '@synclab/ui';
export default function Example() {
  return (
    <Panel>
      <PanelHeader>Queue</PanelHeader>
      <PanelBody>Nothing pending</PanelBody>
      <PanelFooter>Last checked locally</PanelFooter>
    </Panel>
  );
}
