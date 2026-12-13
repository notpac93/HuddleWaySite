<script lang="ts">
  import type { PortalIconName } from '../../../lib/ui/portalIcons';
  import Icon from '../ui/Icon.svelte';

  export let icon: PortalIconName;
  export let label: string;
  export let activate: () => void;
  export let tool = false;
</script>

<button type="button" class="crm-message-choice" class:crm-message-choice-tool={tool}
  aria-haspopup={tool ? 'dialog' : undefined} on:click={activate}>
  <span class="crm-message-choice-icon"><Icon name={icon} size={20} /></span>
  <Icon name="chevronRight" size={16} className="crm-message-choice-arrow" />
  <span class="crm-message-choice-label">{label}</span>
</button>
