import type { SealedComponent } from './sealed-catalog';
import { BURSTS } from '../comic/bursts';
/**
 * Components that belong to this UI's catalog directly (no registration step). They are added to
 * the sealed list at render time, so a sealed component of the same name always wins.
 */
export const comicCatalogComponents: SealedComponent[] = [
  {
    name: 'Burst',
    category: 'feedback',
    description: 'A comic burst for one real backend event. Never shown without the event.',
    slots: [],
    props_schema: { type: 'object', properties: { event: { type: 'string', enum: Object.keys(BURSTS) } }, required: ['event'] }
  },
  {
    name: 'SpeechBalloon',
    category: 'content',
    description: "The identity's own voice in a speech balloon.",
    slots: [],
    props_schema: { type: 'object', properties: { text: { type: 'string' }, speaker: { type: ['string', 'null'] } }, required: ['text'] }
  },
  {
    name: 'ReceiptCard',
    category: 'content',
    description: 'A stamped receipt. Capability fields are stripped before rendering.',
    slots: [],
    props_schema: {
      type: 'object',
      properties: { receipt: { type: 'object', additionalProperties: true }, anchored: { type: ['boolean', 'null'] } },
      required: ['receipt']
    }
  },
  {
    name: 'ContainerNavigation',
    category: 'navigation',
    description: 'Same-origin navigation between this identity container\'s workspace and compliance view.',
    slots: [],
    props_schema: {
      type: 'object',
      properties: { current: { type: 'string', enum: ['workspace', 'compliance'] } },
      required: ['current'],
      additionalProperties: false
    }
  },
  {
    name: 'CompliancePage',
    category: 'content',
    description: 'The identity container\'s compliance workspace. It does not navigate to a host-wide identity.',
    slots: [],
    props_schema: { type: 'object', properties: {}, additionalProperties: false }
  },
  // Legacy operation-dashboard-ui-07 element names used by saved reference specs
  // (references/recovered/cms-aug21.spec.json). Same prop contracts as the
  // reference catalog (src/json-render/catalog/catalog.ts).
  {
    name: 'badge',
    category: 'content',
    description: 'Outlined tag.',
    slots: [],
    props_schema: { type: 'object', properties: { text: { type: ['string', 'null'] }, label: { type: ['string', 'null'] }, tone: { type: ['string', 'null'], enum: ['default', 'ok', 'warn', 'danger', 'info', null] } } }
  },
  {
    name: 'card',
    category: 'layout',
    description: 'Bordered group used by generated JSON/schema trees.',
    slots: ['default'],
    props_schema: { type: 'object', properties: { title: { type: ['string', 'null'] }, subtitle: { type: ['string', 'null'] }, tone: { type: ['string', 'null'], enum: ['default', 'ok', 'warn', 'danger', null] } } }
  },
  {
    name: 'cardEl',
    category: 'layout',
    description: 'Titled surface card.',
    slots: ['default'],
    props_schema: { type: 'object', properties: { title: { type: ['string', 'null'] }, subtitle: { type: ['string', 'null'] } } }
  },
  {
    name: 'grid',
    category: 'layout',
    description: 'Fixed-column grid.',
    slots: ['default'],
    props_schema: { type: 'object', properties: {} }
  },
  {
    name: 'heading',
    category: 'typography',
    description: 'Section heading.',
    slots: [],
    props_schema: { type: 'object', properties: { text: { type: 'string' }, level: { enum: [1, 2, 3, null] } }, required: ['text'] }
  },
  {
    name: 'statCard',
    category: 'content',
    description: 'Single headline metric.',
    slots: [],
    props_schema: { type: 'object', properties: { label: { type: 'string' }, value: { type: ['string', 'number'] }, sub: { type: ['string', 'null'] }, variant: { type: ['string', 'null'], enum: ['default', 'ok', 'warn', 'danger', null] }, tone: { type: ['string', 'null'], enum: ['default', 'ok', 'warn', 'danger', null] } }, required: ['label', 'value'] }
  },
  {
    name: 'text',
    category: 'typography',
    description: 'Monospace body text.',
    slots: [],
    props_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }
  },
];
export function withComicComponents(sealed: SealedComponent[]): SealedComponent[] {
  const have = new Set(sealed.map((c) => c.name));
  return [...sealed, ...comicCatalogComponents.filter((c) => !have.has(c.name))];
}
