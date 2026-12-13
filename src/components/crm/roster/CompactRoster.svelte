<script lang="ts">
  import { tenantIdStore } from '../../../lib/authStore';
  import type { RosterPlayerRecord } from '../../../lib/api/BackendApi';
  import { modalFocus } from '../../../lib/ui/modalFocus';
  import Icon from '../ui/Icon.svelte';
  export let players: RosterPlayerRecord[] = [];
  export let teams: any[] = [];
  export let openId = '';
  export let onOpenPlayer: (player: RosterPlayerRecord) => void = () => {};
  export let loading = false;
  export let error = '';
  export let truncated = false;
  export let activeResultId: string | null = null;
  export let onTargetConsumed: (id: string) => void = () => {};
  export let onAddPlayer: () => void = () => {};
  export let onImportPlayers: () => void = () => {};
  let query = '', teamFilter = '', sort = 'name';
  let filtersOpen = false, toolsOpen = false;
  let scopeTenant = $tenantIdStore;
  let consumedResultId: string | null = null;
  $: if ($tenantIdStore !== scopeTenant) {
    scopeTenant = $tenantIdStore;
    query = ''; teamFilter = ''; sort = 'name';
    consumedResultId = null; filtersOpen = false; toolsOpen = false;
  }
  $: filtered = players.filter(p => [p.name, p.profile?.guardianName].filter(Boolean).join(' ').toLowerCase().includes(query.toLowerCase()) && (!teamFilter || p.teamIds?.includes(teamFilter) || p.teamId === teamFilter)).sort((a,b) => sort === 'age' ? (a.profile?.ageGroup || '').localeCompare(b.profile?.ageGroup || '', undefined, { numeric: true }) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name));
  $: if (activeResultId !== consumedResultId) {
    if (!activeResultId) consumedResultId = null;
    else {
      const target = players.find(player => player.id === activeResultId);
      if (target) {
        consumedResultId = activeResultId;
        query = ''; teamFilter = '';
        onOpenPlayer(target);
        onTargetConsumed(activeResultId);
      }
    }
  }
  function download() {
    const quote = (v: unknown) => `"${String(v ?? '').replaceAll('"','""').replace(/^\s*[=+@-]/, "'$&")}"`;
    const csv = [['Name','Age group','Grade','Team'], ...filtered.map(p=>[p.name,p.profile?.ageGroup,p.profile?.grade,p.team])].map(row=>row.map(quote).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type:'text/csv;charset=utf-8;' })); const link = document.createElement('a'); link.href = url; link.download = 'roster.csv'; link.click(); URL.revokeObjectURL(url); toolsOpen = false;
  }
</script>

<section class="compact-roster" aria-label="Player roster">
  <div class="roster-controls"><label class="search"><Icon name="search" size={20} /><input type="search" bind:value={query} placeholder="Search players" aria-label="Search players or guardians" /></label><button class="icon-button" type="button" aria-label="Filter and sort players" aria-pressed={Boolean(teamFilter || sort !== 'name')} on:click={() => filtersOpen = true}><Icon name="filter" size={20} /></button><button class="icon-button tools" type="button" aria-label="Roster tools" on:click={() => toolsOpen = true}>•••</button></div>
  {#if teamFilter || sort !== 'name'}<div class="active-filter"><span>{teams.find(t => t.id === teamFilter)?.name || (sort === 'age' ? 'Age group' : '')}</span><button type="button" on:click={() => { teamFilter = ''; sort = 'name'; }}>Clear</button></div>{/if}
  {#if loading}<p role="status">Loading roster…</p>{:else if error}<p role="alert">{error}</p>{:else}
    <div class="player-list">
      {#each filtered as p (p.id)}
        <article class="player-entry">
          <button type="button" class="player-toggle" aria-haspopup="dialog" aria-expanded={openId === p.id} on:click={() => onOpenPlayer(p)}>
            <span class="avatar" aria-hidden="true">{p.name.split(/\s+/).map(part => part[0]).slice(0,2).join('')}</span>
            <span class="identity"><strong>{p.name}</strong><span class="metadata">{[p.profile?.ageGroup,p.profile?.grade ? `Grade ${p.profile.grade}` : '',p.team !== 'Unassigned' ? p.team : ''].filter(Boolean).join(' · ') || p.role}</span>{#if p.profile?.guardianName}<span class="metadata">Guardian · {p.profile.guardianName}</span>{/if}</span>
            <span class:expanded={openId === p.id}><Icon name="chevronDown" size={16} /></span>
          </button>
        </article>
      {:else}<p class="empty">{query || teamFilter ? 'No matching players.' : 'No players yet.'}</p>{/each}
    </div>
    {#if truncated}<p class="scope-note" role="status">This roster is incomplete. Narrow the team scope to see more players.</p>{/if}
  {/if}
</section>
{#if filtersOpen || toolsOpen}
  <div class="options-backdrop" role="presentation" on:click|self={() => { filtersOpen = false; toolsOpen = false; }}><div class="options" role="dialog" aria-modal="true" aria-label={filtersOpen ? 'Filter and sort' : 'Roster tools'} tabindex="-1" use:modalFocus={{ onEscape: () => { filtersOpen = false; toolsOpen = false; } }}><header><h3>{filtersOpen ? 'Filter & sort' : 'Roster tools'}</h3><button type="button" class="icon-button" aria-label="Close roster options" on:click={() => { filtersOpen = false; toolsOpen = false; }}><Icon name="close" size={20} /></button></header>
  {#if filtersOpen}<label>Team<select bind:value={teamFilter}><option value="">All teams</option>{#each teams as team}<option value={team.id}>{team.name || team.title}</option>{/each}</select></label><label>Sort<select bind:value={sort}><option value="name">Name A–Z</option><option value="age">Age group</option></select></label><button type="button" class="crm-ui-button-primary" on:click={() => filtersOpen = false}>Done</button>{:else}<button class="tool" type="button" on:click={() => { toolsOpen = false; onAddPlayer(); }}>Add player</button><button class="tool" type="button" on:click={() => { toolsOpen = false; onImportPlayers(); }}>Import CSV</button><button class="tool" type="button" on:click={download}>Export roster</button>{/if}
  </div></div>
{/if}
<style>
  .compact-roster,.options{--roster-line:color-mix(in srgb,var(--crm-brand-primary,#003366) 14%,white);--roster-tint:color-mix(in srgb,var(--crm-brand-primary,#003366) 4%,white)}
  .compact-roster{color:var(--crm-text,#172033)}.roster-controls{display:flex;gap:8px;margin-bottom:14px}.search{display:flex;align-items:center;gap:8px;min-width:0;flex:1;border:1px solid var(--roster-line);border-radius:10px;padding:0 12px;background:var(--crm-surface,#fff);color:var(--crm-muted,#596170)}.search input{border:0;background:transparent;min-width:0;width:100%;min-height:46px;outline:0;font-size:16px;color:var(--crm-text,#172033)}.search:focus-within{outline:2px solid var(--crm-brand-focus)}.icon-button{min-width:44px;min-height:44px;border:1px solid var(--roster-line);border-radius:10px;display:grid;place-items:center;background:var(--crm-surface,#fff);color:var(--crm-brand-link)}.tools{min-width:30px;border:0;background:transparent}.active-filter{display:flex;justify-content:space-between;font-size:12px;margin-bottom:10px}.active-filter button{color:var(--crm-brand-link);min-height:36px}
  .player-list{background:var(--crm-surface,#fff);border:1px solid var(--roster-line);border-radius:16px;overflow:hidden}.player-entry+.player-entry{border-top:1px solid var(--roster-line)}.player-toggle{display:flex;align-items:center;gap:10px;min-width:0;width:100%;min-height:74px;padding:13px 10px 13px 13px;text-align:left;background:transparent;border:0;color:inherit}.avatar{width:32px;min-width:32px;height:32px;border-radius:10px;background:var(--roster-tint);color:var(--crm-brand-link);display:grid;place-items:center;font-size:11px;font-weight:700}.identity{flex:1;min-width:0}.identity strong{display:block;font-size:14px;overflow-wrap:anywhere}.metadata{display:block;margin-top:3px;font-size:12px;color:var(--crm-muted,#596170);overflow-wrap:anywhere}.expanded{transform:rotate(180deg)}.player-toggle:focus-visible{outline-offset:-4px}
  .empty{padding:24px 14px;text-align:center;font-size:13px}.scope-note{font-size:12px;margin-top:12px}
  .options-backdrop{position:fixed;inset:0;z-index:60;background:var(--crm-modal-scrim,rgb(8 25 46 / .4));display:flex;align-items:flex-end;justify-content:center}.options{width:100%;max-width:440px;padding:14px 18px max(20px,env(safe-area-inset-bottom));background:var(--crm-modal-surface,#fff);border-radius:22px 22px 0 0;max-height:90dvh;overflow:auto}.options header{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}.options h3{font-size:18px;font-weight:700}.options label{display:grid;gap:6px;margin:12px 0;font-size:12px;font-weight:600}.options select{width:100%;min-height:44px;border:1px solid var(--roster-line);border-radius:10px;padding:10px;background:var(--crm-surface,#fff)}.options>.crm-ui-button-primary{width:100%;margin-top:12px;min-height:44px}.tool{display:block;width:100%;text-align:left;min-height:50px;border-bottom:1px solid var(--roster-line);font-size:14px}
</style>
