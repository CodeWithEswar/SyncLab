import { useState } from 'react';

import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  Icon,
  SidebarFooter,
  SidebarRail,
  SidebarInset,
  SidebarTrigger,
} from '@synclab/ui';
export default function Example() {
  const [active, setActive] = useState(false);
  return (
    <SidebarProvider>
      <div className="flex h-60 min-w-0">
        <Sidebar aria-label="Example sidebar">
          <SidebarHeader>Views</SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>Saved</SidebarGroupLabel>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    active={active}
                    onClick={() => setActive(!active)}
                    icon={<Icon name="folder" />}
                  >
                    Drafts
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroup>
          </SidebarContent>
          <SidebarFooter>Local</SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset>
          <SidebarTrigger />
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
