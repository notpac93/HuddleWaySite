<script lang="ts">
  import SectionEyebrow from '../../src/components/crm/ui/SectionEyebrow.svelte';
  import CrmShell from '../../src/components/crm/CrmShell.svelte';

  let activeTab = 'Activity';
  let activeResultId: string | null = null;
  const tabs = [
    { name: 'Activity', icon: '' },
    { name: 'Roster', icon: '' },
    { name: 'Teams', icon: '' },
    { name: 'Events', icon: '' },
    { name: 'Documents', icon: 'documents' },
    { name: 'Staff', icon: 'staff' },
    { name: 'My App', icon: 'myApp' },
  ];
</script>

<CrmShell bind:activeTab bind:activeResultId {tabs}>
  <SectionEyebrow label="Program section" />
  <output aria-label="current tab">{activeTab}</output>
  <output aria-label="current result id">{activeResultId || ''}</output>
</CrmShell>
