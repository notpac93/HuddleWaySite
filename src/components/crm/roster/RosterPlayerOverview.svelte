<script lang="ts">
  import type { ParticipantRelationships, RosterPlayerDetails, RosterPlayerRecord } from '../../../lib/api/BackendApi';
  import RosterDetailDisclosure from './RosterDetailDisclosure.svelte';

  type DirectoryEntry = { id: string; name?: string; title?: string; division?: string; status?: string };
  export let player: RosterPlayerRecord;
  export let details: RosterPlayerDetails | null;
  export let relationships: ParticipantRelationships | null;
  export let teams: DirectoryEntry[];
  export let seasons: DirectoryEntry[];
  export let loading: boolean;
  export let groupLabel = 'Teams';

  function directoryName(entries: DirectoryEntry[], id: string) {
    const entry = entries.find(item => item.id === id);
    return entry?.name || entry?.title || '';
  }

  function seasonAssignments(relationships: ParticipantRelationships | null, details: RosterPlayerDetails | null, teams: DirectoryEntry[], seasons: DirectoryEntry[]) {
    return relationships?.seasonAssignments ?? details?.seasonMemberships.map(membership => {
      const season = seasons.find(entry => entry.id === membership.seasonId);
      const teamId = membership.teamId || '';
      return {
        teamId,
        teamName: directoryName(teams, teamId),
        division: teams.find(entry => entry.id === teamId)?.division || '',
        seasonName: season?.name || season?.title || 'Season unavailable',
        seasonStatus: season?.status || '',
      };
    }) ?? null;
  }

  $: profile = details?.profile ?? player.profile;
  $: guardianName = profile?.guardianName || '';
  $: phone = profile?.phone || '';
  $: email = profile?.email || player.email || '';
  $: assignments = seasonAssignments(relationships, details, teams, seasons);
  $: past = assignments?.filter(item => ['completed', 'archived'].includes(item.seasonStatus)) ?? [];
  $: current = assignments?.filter(item => !['completed', 'archived'].includes(item.seasonStatus)) ?? [];
  $: assignedTeamIds = details?.teamIds ?? (player.teamIds?.length ? player.teamIds : player.teamId ? [player.teamId] : []);
  $: teamRows = relationships?.relationships ?? assignedTeamIds.map(teamId => ({
    teamId,
    name: directoryName(teams, teamId) || (teamId === player.teamId ? player.team : '') || 'Team unavailable',
    division: teams.find(item => item.id === teamId)?.division || '',
    role: '', status: '', availability: '',
  }));
  $: standaloneSeasons = current.filter(item => !teamRows.some(team => team.teamId === item.teamId));
</script>

<section class="overview" aria-labelledby="roster-assignment-heading">
  <h3 id="roster-assignment-heading">{groupLabel} &amp; seasons</h3>
  <div class="assignment-list">
    {#each teamRows as team}
      <div class="assignment">
        <p><strong>{team.name}</strong>{#if team.division} · {team.division}{/if}</p>
        {#each current.filter(item => item.teamId === team.teamId) as season}
          <p class="meta">{season.seasonName}{#if season.seasonStatus === 'upcoming'} · Upcoming{/if}</p>
        {:else}
          {#if assignments && team.teamId}<p class="meta">No season assigned</p>{/if}
        {/each}
        {#if team.status && team.status !== 'Active' || team.availability}
          <p class="meta">{[team.role, team.status, team.availability].filter(Boolean).join(' · ')}</p>
        {/if}
      </div>
    {/each}
    {#each standaloneSeasons as season}
      <div class="assignment">
        <p><strong>{season.teamName || (season.teamId ? 'Team unavailable' : 'Unassigned')}</strong>{#if season.division} · {season.division}{/if}</p>
        <p class="meta">{season.seasonName}{#if season.seasonStatus === 'upcoming'} · Upcoming{/if}</p>
      </div>
    {/each}
    {#if !teamRows.length && !standaloneSeasons.length}
      <p class="assignment meta">{loading ? 'Loading assignments…' : relationships || details ? 'Unassigned' : 'Assignment details unavailable'}</p>
    {:else if !assignments && !loading}
      <p class="assignment meta">Season details unavailable</p>
    {/if}
    {#if past.length}
      <RosterDetailDisclosure title="Past teams & seasons" id="roster-past-assignments">
        <ul>{#each past as item}<li>{item.seasonName}{#if item.teamName} · {item.teamName}{/if}{#if item.division} · {item.division}{/if}</li>{/each}</ul>
      </RosterDetailDisclosure>
    {/if}
  </div>
</section>

<section class="overview" aria-labelledby="roster-contacts-heading">
  <h3 id="roster-contacts-heading">Family &amp; contacts</h3>
  <div class="contacts">
    <div class="contact">
      {#if guardianName || phone || email}
        <strong>{guardianName || 'Registration contact'}</strong>
        {#if guardianName}<p class="meta">Parent or guardian</p>{/if}
        <div class="contact-values">
          {#if phone}<span>{phone}</span>{/if}
          {#if email}<span>{email}</span>{/if}
        </div>
        <div class="actions">
          {#if phone && /\d/.test(phone)}<a class="crm-ui-button-secondary" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>Call</a>{/if}
          {#if email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)}<a class="crm-ui-button-primary" href={`mailto:${encodeURIComponent(email).replace('%40', '@')}`}>Email</a>{/if}
        </div>
      {:else}
        <p class="meta">{loading ? 'Loading contacts…' : details ? 'No guardian contact on file.' : 'Guardian contact details unavailable.'}</p>
      {/if}
    </div>
    {#each details?.additionalContacts ?? [] as contact, index}
      <RosterDetailDisclosure title={contact.role === 'emergency' ? 'Emergency contact' : 'Additional guardian'} id={`roster-contact-${index}`}>
        <strong>{contact.name || contact.relationship}</strong>
        {#if contact.name && contact.relationship}<p class="meta">{contact.relationship}</p>{/if}
        <div class="contact-values">{#if contact.phone}<span>{contact.phone}</span>{/if}{#if contact.email}<span>{contact.email}</span>{/if}</div>
      </RosterDetailDisclosure>
    {/each}
  </div>
</section>

<style>
  h3 { margin: 0 0 8px; font-size: 14px; font-weight: 700; }
  .assignment-list, .contacts { border: 1px solid var(--roster-line); border-radius: 12px; background: var(--crm-surface, #fff); overflow: clip; }
  .assignment { padding: 10px 13px; background: var(--roster-tint); }
  .assignment + .assignment { border-top: 1px solid var(--roster-line); }
  .contact { padding: 12px 13px; }
  .contact-values, .actions { display: flex; flex-wrap: wrap; gap: 5px 12px; margin-top: 6px; }
  .actions:not(:empty) { margin-top: 10px; }
  .actions a { min-height: 44px; display: inline-flex; align-items: center; }
  .meta { color: var(--crm-muted, #596170); font-size: 13px; }
  p, ul { margin: 0; }
  li + li { margin-top: 5px; }
  .contact-values span { overflow-wrap: anywhere; min-width: 0; }
</style>
