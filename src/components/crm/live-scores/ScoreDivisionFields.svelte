<script lang="ts">
  export let names: string[];
  export let firstLabel = 'Division 1';
  export let busy = false;
  let nextId = names.length;
  let ids = names.map((_, index) => index);

  function add() {
    ids = [...ids, nextId++];
    names = [...names, ''];
  }

  function remove(index: number) {
    ids = ids.filter((_, position) => position !== index);
    names = names.filter((_, position) => position !== index);
  }
</script>

<fieldset>
  <legend>Divisions</legend>
  {#each ids as id, index (id)}
    <div class="score-division-field">
      <label>{index === 0 ? firstLabel : `Division ${index + 1}`}
        <input maxlength="80" bind:value={names[index]} placeholder="Type a division name" disabled={busy} />
      </label>
      {#if index > 0}
        <button type="button" class="score-icon" aria-label={`Remove division ${index + 1}`}
          disabled={busy} on:click={() => remove(index)}>×</button>
      {/if}
    </div>
  {/each}
  <button type="button" class="score-text-button" disabled={busy || names.length >= 100} on:click={add}>+ Add division</button>
</fieldset>
