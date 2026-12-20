#!/usr/bin/env node
/**
 * Проверка данных архива OAK Foundation.
 * Запуск: npm run validate  (или: node scripts/validate-data.mjs)
 * Зависимостей нет — используется только Node.js.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (relativePath) =>
  JSON.parse(readFileSync(resolve(root, relativePath), 'utf8'));

const errors = [];
const warnings = [];
const fail = (path, message) => errors.push(`${path}: ${message}`);
const warn = (path, message) => warnings.push(`${path}: ${message}`);

const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isTextArray = (value) =>
  Array.isArray(value) && value.length > 0 && value.every(isText);
const isAccess = (value) => Number.isInteger(value) && value >= 1 && value <= 4;

let site;
let entities;
let docs;
try {
  site = readJson('data/site.json');
  entities = readJson('data/entities.json');
  docs = readJson('data/secret-documents.json');
} catch (error) {
  console.error('Не удалось прочитать JSON:', error.message);
  process.exit(1);
}

/* ------------------------------------------------------------------ */
/* site.json                                                          */
/* ------------------------------------------------------------------ */
if (!site.org || typeof site.org !== 'object') {
  fail('data/site.json', 'нет объекта org');
} else {
  for (const field of ['name', 'nameRu', 'short', 'motto', 'mottoRu', 'founded', 'sector', 'status', 'tagline', 'intro', 'history']) {
    if (!isText(site.org[field])) fail('data/site.json', `org.${field} должен быть непустой строкой`);
  }
  if (!/^[A-Z]{3}$/.test(site.org.short || '')) {
    fail('data/site.json', 'org.short должен состоять из трёх заглавных латинских букв');
  }
}

if (!Array.isArray(site.classes) || site.classes.length < 3) {
  fail('data/site.json', 'classes должен быть массивом минимум из трёх классов');
} else {
  const keys = new Set();
  const names = new Set();
  const orders = new Set();
  site.classes.forEach((item, index) => {
    const path = `data/site.json classes[${index}]`;
    if (!isText(item.key)) fail(path, 'нет key');
    if (keys.has(item.key)) fail(path, `повторяющийся key «${item.key}»`);
    keys.add(item.key);
    if (!isText(item.name)) fail(path, 'нет name');
    if (names.has(item.name)) fail(path, `повторяющееся имя «${item.name}»`);
    names.add(item.name);
    if (!isText(item.nameEn)) fail(path, 'нет nameEn');
    if (!isText(item.description)) fail(path, 'нет description');
    if (!/^#[0-9a-fA-F]{6}$/.test(item.color || '')) fail(path, 'color должен быть цветом вида #rrggbb');
    if (!Number.isInteger(item.order)) fail(path, 'order должен быть целым числом');
    if (orders.has(item.order)) fail(path, `повторяющийся order «${item.order}»`);
    orders.add(item.order);
  });
}

if (!Array.isArray(site.accessLevels) || site.accessLevels.length !== 4) {
  fail('data/site.json', 'accessLevels должен содержать 4 уровня');
} else {
  const levels = new Set();
  const codes = new Set();
  site.accessLevels.forEach((item, index) => {
    const path = `data/site.json accessLevels[${index}]`;
    if (!isAccess(item.level)) fail(path, 'level должен быть от 1 до 4');
    if (levels.has(item.level)) fail(path, `повторяющийся уровень ${item.level}`);
    levels.add(item.level);
    if (!isText(item.label)) fail(path, 'нет label');
    if (!isText(item.description)) fail(path, 'нет description');
    if (item.level > 1) {
      if (!isText(item.code)) fail(path, 'для уровня выше первого нужен code');
      const normalized = item.code.toUpperCase();
      if (codes.has(normalized)) fail(path, `повторяющийся код «${item.code}»`);
      codes.add(normalized);
    }
  });
}

if (!Array.isArray(site.timeline) || site.timeline.length === 0) {
  fail('data/site.json', 'timeline должен быть непустым массивом');
}
if (!Array.isArray(site.rules) || site.rules.length === 0) {
  fail('data/site.json', 'rules должен быть непустым массивом');
}

/* ------------------------------------------------------------------ */
/* entities.json                                                      */
/* ------------------------------------------------------------------ */
const classKeys = new Set((site.classes || []).map((item) => item.key));
const entityIds = new Set();
const entityIndices = new Set();

if (!Array.isArray(entities) || entities.length === 0) {
  fail('data/entities.json', 'должен быть непустым массивом');
} else {
  const ids = new Set();
  entities.forEach((item, index) => {
    const path = `data/entities.json entities[${index}] (${item.id || 'без id'})`;
    for (const field of ['id', 'index', 'title', 'status', 'discovered', 'location', 'curator', 'coverStory', 'summary']) {
      if (!isText(item[field])) fail(path, `${field} должен быть непустой строкой`);
    }
    if (ids.has(item.id)) fail(path, `повторяющийся id «${item.id}»`);
    ids.add(item.id);
    entityIds.add(item.id);
    if (entityIndices.has(item.index)) fail(path, `повторяющийся индекс «${item.index}»`);
    entityIndices.add(item.index);
    if (!/^OAK-\d{3,}$/.test(item.index || '')) fail(path, 'index должен иметь вид OAK-001');
    if (!classKeys.has(item.classKey)) fail(path, `неизвестный класс «${item.classKey}»`);
    if (!isAccess(item.access)) fail(path, 'access должен быть целым числом от 1 до 4');
    if (!Array.isArray(item.tags) || item.tags.length === 0) fail(path, 'tags должен быть непустым массивом');
    if (!isTextArray(item.description)) fail(path, 'description должен быть массивом непустых абзацев');
    if (!isTextArray(item.containment)) fail(path, 'containment должен быть массивом непустых пунктов');
    if (!Array.isArray(item.incidents) || item.incidents.length === 0) {
      fail(path, 'incidents должен быть непустым массивом');
    } else {
      item.incidents.forEach((incident, incidentIndex) => {
        const ip = `${path} incidents[${incidentIndex}]`;
        for (const field of ['code', 'date', 'title', 'text', 'protocol', 'result']) {
          if (!isText(incident[field])) fail(ip, `${field} должен быть непустой строкой`);
        }
      });
    }
    if (!Array.isArray(item.addenda)) {
      fail(path, 'addenda должен быть массивом (может быть пустым)');
    } else {
      item.addenda.forEach((addendum, addendumIndex) => {
        const ap = `${path} addenda[${addendumIndex}]`;
        if (!isText(addendum.title)) fail(ap, 'нет title');
        if (!isAccess(addendum.access)) fail(ap, 'access должен быть от 1 до 4');
        if (!isTextArray(addendum.text)) fail(ap, 'text должен быть массивом непустых абзацев');
        if (isAccess(item.access) && isAccess(addendum.access) && addendum.access < item.access) {
          warn(ap, 'доступ дополнения ниже доступа самого дела — проверьте, так ли задумано');
        }
      });
    }
    if (!Array.isArray(item.related)) fail(path, 'related должен быть массивом id (может быть пустым)');
    if (typeof item.featured !== 'boolean') fail(path, 'featured должен быть true или false');
    if (item.listed !== undefined && typeof item.listed !== 'boolean') {
      fail(path, 'listed должен быть true или false, если указан');
    }
    if (item.listed === false) {
      if (item.featured === true) {
        warn(path, 'скрытая запись помечена featured: true — на главную она не попадёт, но проверьте задумку');
      }
      if (!Array.isArray(item.discovery) || item.discovery.length === 0) {
        warn(path, 'у скрытой записи нет discovery — её можно найти только по прямой ссылке');
      }
    }
    if (item.discovery !== undefined && !isTextArray(item.discovery)) {
      fail(path, 'discovery должен быть массивом непустых строк');
    }
    if (item.attachments !== undefined) {
      if (!Array.isArray(item.attachments)) {
        fail(path, 'attachments должен быть массивом');
      } else {
        item.attachments.forEach((attachment, attachmentIndex) => {
          const ap = `${path} attachments[${attachmentIndex}]`;
          for (const field of ['type', 'src', 'alt']) {
            if (!isText(attachment[field])) fail(ap, `${field} должен быть непустой строкой`);
          }
          for (const field of ['caption', 'credit']) {
            if (attachment[field] !== undefined && !isText(attachment[field])) {
              fail(ap, `${field} должен быть непустой строкой, если указан`);
            }
          }
          if (attachment.access !== undefined && !isAccess(attachment.access)) {
            fail(ap, 'access должен быть целым числом от 1 до 4');
          }
          if (attachment.available !== undefined && typeof attachment.available !== 'boolean') {
            fail(ap, 'available должен быть true или false');
          }
          if (isAccess(item.access) && isAccess(attachment.access) && attachment.access < item.access) {
            warn(ap, 'доступ фотоматериала ниже доступа самого дела');
          }
          if (attachment.available !== false && isText(attachment.src)) {
            const assetPath = resolve(root, attachment.src);
            if (!existsSync(assetPath)) fail(ap, `файл не найден: ${attachment.src}`);
          }
        });
      }
    }
  });

  entities.forEach((item) => {
    for (const relatedId of item.related || []) {
      if (!entityIds.has(relatedId)) fail(`data/entities.json ${item.id}`, `related ссылается на неизвестное дело «${relatedId}»`);
    }
  });
}

/* ------------------------------------------------------------------ */
/* secret-documents.json                                              */
/* ------------------------------------------------------------------ */
const docIds = new Set();
if (!Array.isArray(docs) || docs.length === 0) {
  fail('data/secret-documents.json', 'должен быть непустым массивом');
} else {
  docs.forEach((doc, index) => {
    const path = `data/secret-documents.json docs[${index}] (${doc.id || 'без id'})`;
    for (const field of ['id', 'docNumber', 'date', 'title', 'subtitle', 'stamp', 'summary', 'body', 'signature']) {
      if (field === 'body') continue;
      if (!isText(doc[field])) fail(path, `${field} должен быть непустой строкой`);
    }
    if (docIds.has(doc.id)) fail(path, `повторяющийся id «${doc.id}»`);
    docIds.add(doc.id);
    if (!isAccess(doc.access)) fail(path, 'access должен быть от 1 до 4');
    if (!isTextArray(doc.body)) fail(path, 'body должен быть массивом непустых абзацев');
    if (doc.list !== undefined && !isTextArray(doc.list)) fail(path, 'list должен быть массивом непустых строк');
    if (doc.entries !== undefined) {
      if (!Array.isArray(doc.entries) || doc.entries.length === 0) {
        fail(path, 'entries должен быть непустым массивом');
      } else {
        doc.entries.forEach((entry, i) => {
          for (const field of ['number', 'date', 'title', 'note']) {
            if (!isText(entry[field])) fail(`${path} entries[${i}]`, `${field} должен быть непустой строкой`);
          }
          if (entry.entityId !== undefined) {
            if (!isText(entry.entityId)) {
              fail(`${path} entries[${i}]`, 'entityId должен быть непустой строкой');
            } else if (!entityIds.has(entry.entityId)) {
              fail(`${path} entries[${i}]`, `entityId ссылается на неизвестное дело «${entry.entityId}»`);
            }
          }
        });
      }
    }
    if (doc.lines !== undefined) {
      if (!Array.isArray(doc.lines) || doc.lines.length === 0) {
        fail(path, 'lines должен быть непустым массивом');
      } else {
        doc.lines.forEach((line, i) => {
          for (const field of ['time', 'speaker', 'text']) {
            if (!isText(line[field])) fail(`${path} lines[${i}]`, `${field} должен быть непустой строкой`);
          }
        });
      }
    }
    for (const relatedId of doc.relatedEntities || []) {
      if (!entityIds.has(relatedId)) fail(path, `relatedEntities ссылается на неизвестное дело «${relatedId}»`);
    }
    if (doc.access > 4) fail(path, 'недопустимый уровень доступа');
  });
}

/* ------------------------------------------------------------------ */
/* Результат                                                          */
/* ------------------------------------------------------------------ */
if (warnings.length) {
  console.warn('\nПредупреждения:');
  for (const message of warnings) console.warn(`  • ${message}`);
}

if (errors.length) {
  console.error(`\nПроверка не пройдена. Ошибок: ${errors.length}`);
  for (const message of errors) console.error(`  • ${message}`);
  process.exit(1);
}

const hiddenCount = entities.filter((item) => item.listed === false).length;
console.log(`Данные корректны:
  • объектов в открытом реестре: ${entities.length - hiddenCount}
  • скрытых записей: ${hiddenCount}
  • всего объектов: ${entities.length}
  • классов угрозы: ${site.classes.length}
  • уровней допуска: ${site.accessLevels.length}
  • секретных документов: ${docs.length}`);
