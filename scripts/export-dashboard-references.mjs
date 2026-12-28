import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { referenceBundle } = await import(pathToFileURL(path.resolve('.reference-build/references.js')).href);
// Reference generation only. Neither the browser nor the normal app build reads another checkout.
const source = path.resolve(process.argv[2] ?? '../3tchedDbus');
const generator = JSON.parse(fs.readFileSync(path.join(source, 'schemas/json-render/popart-generator-catalog.v1.json'), 'utf8'));
const application = fs.readFileSync(path.join(source, 'crates/op-plugins/src/state_plugins/json_render_application_profile.json'));
const profile = {
  format: '3tched.canvas-profile.v1',
  limits: generator.limits,
  components: generator.components.map(({ name, category, description, slots, events, props_schema }) =>
    ({ name, category, description, slots, events, props_schema })),
  actions: generator.actions,
};
const bundle = referenceBundle(profile);
fs.writeFileSync('references/application-profile.json', application);
const root = 'references/operation-dashboard-ui-07';
fs.mkdirSync(`${root}/specs`, { recursive: true });
for (const entry of bundle.examples) {
  fs.writeFileSync(`${root}/specs/${entry.id}.json`, JSON.stringify(entry.spec, null, 2) + '\n');
}
fs.writeFileSync(`${root}/catalog.schema.json`, JSON.stringify(bundle.catalogSchema, null, 2) + '\n');
fs.writeFileSync('references/canvas-profile.json', JSON.stringify(profile, null, 2) + '\n');
fs.writeFileSync(`${root}/catalog.prompt.txt`, bundle.catalogPrompt + '\n');
const manifest = JSON.parse(fs.readFileSync(`${root}/manifest.json`, 'utf8'));
manifest.catalog = { schema: 'catalog.schema.json', prompt: 'catalog.prompt.txt', inventory: 'element-inventory.json' };
for (const item of manifest.menu_items) {
  item.exampleSpec = `specs/${item.id}.json`;
  const entry = bundle.examples.find(example => example.id === item.id);
  item.elements = [...new Set(Object.values(entry.spec.elements).map(element => element.type))];
}
fs.writeFileSync(`${root}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
console.log(`Exported ${bundle.examples.length} source-linked compositions and their catalog.`);
