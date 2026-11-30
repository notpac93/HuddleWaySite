import { publicEnvironment, resolveCrmAppPreviewUrl } from '../config/publicEnvironment';

interface PublicScoreEvent {
  id: string;
  tenantId?: string;
  lifecycleStatus?: string;
  isVisible?: boolean;
  isDeleted?: boolean;
  publishAt?: string | null;
}

const validId = /^[\w-]{1,150}$/;

export function publicEventScoreLink(tenantId: string, event?: PublicScoreEvent) {
  if (!event || event.tenantId !== tenantId || !validId.test(tenantId) ||
      !validId.test(event.id) || event.lifecycleStatus?.toLowerCase() !== 'published' ||
      event.isVisible !== true || event.isDeleted === true ||
      (event.publishAt && !(Date.parse(event.publishAt) <= Date.now()))) return '';
  const origin = resolveCrmAppPreviewUrl(publicEnvironment);
  return origin ? new URL(`/scores/live/${tenantId}/${event.id}`, origin).href : '';
}
