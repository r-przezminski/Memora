import type { IconName } from '../../../core/ui/icon';
import type { BodyOf, ResponseOf } from '../../../core/api/api-client';

// Typy danych biblioteki wyprowadzone z API (schema.gen.ts).
export type Folder = ResponseOf<'/api/v1/folders', 'get'>[number];
export type Tag = ResponseOf<'/api/v1/tags', 'get'>[number];
export type ResourcePage = ResponseOf<'/api/v1/resources/query', 'post'>;
export type ResourceItem = ResourcePage['items'][number];
export type CardPage = ResponseOf<'/api/v1/cards/query', 'post'>;
export type CardItem = CardPage['items'][number];
export type Resource = ResponseOf<'/api/v1/resources/{id}', 'get'>;
export type ResourceType = Resource['type'];
export type Note = ResponseOf<'/api/v1/notes/{id}', 'get'>;
export type NoteInput = BodyOf<'/api/v1/notes', 'post'>;
export type QueryBody = BodyOf<'/api/v1/resources/query', 'post'>;

export const RESOURCE_TYPES = [
  'document',
  'link',
  'video',
  'file',
  'diagram',
] as const satisfies readonly ResourceType[];

export const TYPE_ICONS: Record<ResourceType, IconName> = {
  document: 'description',
  link: 'link',
  video: 'smart_display',
  file: 'attach_file',
  diagram: 'account_tree',
};
