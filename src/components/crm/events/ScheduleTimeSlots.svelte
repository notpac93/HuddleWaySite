<script lang="ts">
  import Icon from '../ui/Icon.svelte';

  export let slots: { startTime: string; endTime: string }[];

  function remove(index: number) {
    slots = slots.filter((_, position) => position !== index);
  }
</script>

<fieldset class="times">
  <legend><Icon name="activity" size={16} /> Times</legend>
  {#each slots as slot, index}
    <div class="time-row">
      <label class="schedule-field">Starts<input type="time" aria-label={index === 0 ? 'Start time' : `Start time ${index + 1}`} bind:value={slot.startTime} /></label>
      <label class="schedule-field">Ends<input type="time" aria-label={index === 0 ? 'End time' : `End time ${index + 1}`} bind:value={slot.endTime} /></label>
      {#if index > 0}<button type="button" aria-label={`Remove time slot ${index + 1}`} on:click={() => remove(index)}><Icon name="close" size={16} /></button>{/if}
    </div>
  {/each}
  <button type="button" class="schedule-text-button time-add" on:click={() => slots = [...slots, { startTime: '', endTime: '' }]}><Icon name="plus" size={16} /> Add time slot</button>
</fieldset>

<style>
  .times { min-width:0; border:0; border-top:1px solid var(--crm-border,#dce3ed); margin:0; padding:8px 0 0; }
  legend { display:inline-flex; align-items:center; gap:6px; padding-inline-end:8px; font-size:14px; font-weight:700; }
  legend :global(svg) { color:var(--crm-brand-link); }
  .time-row { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) auto; gap:8px; align-items:end; margin-block-end:6px; }
  .time-row > button { display:grid; place-items:center; width:40px; min-height:44px; border:1px solid var(--crm-border,#dce3ed); border-radius:8px; color:var(--crm-brand-link); }
  .time-add { display:inline-flex; align-items:center; gap:5px; min-height:44px; }
</style>
