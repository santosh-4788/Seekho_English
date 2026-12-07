"""
Builds the bulk English <-> Hindi dictionary used by the GitHub version (frontend/public/dict/).

Free, openly licensed sources (download them first, see docs/content.md):
  * FreeDict English-Hindi 1.6 (GPL-2.0-or-later)          eng-hin.tei     English -> Hindi
  * Open English WordNet 2024 (CC BY 4.0)                   *.xml.gz        English meanings, examples, synonyms, antonyms
  * Wiktionary Hindi entries via kaikki.org (CC BY-SA 4.0)  *.jsonl         Hindi -> English, reversed to add Hindi meanings

Usage:  python tools/build-dictionary.py <eng-hin.tei> <english-wordnet-2024.xml.gz> <kaikki-hindi.jsonl> [out-dir]

Output (format read by frontend/src/local/content.ts):
  en/<first two letters>.json   [{ w, p, h[], d, x, s[], a[], src }]   (non a-z characters become "_")
  hi/<hex code of first char>.json   { hindiKey: [english headwords] }
  meta.json                     { entries, sources: [{ name, licence, url, entries }] }
"""
import gzip, json, os, re, sys, unicodedata
import xml.etree.ElementTree as ET
from collections import defaultdict

tei_path, wn_path, kaikki_path = sys.argv[1:4]
out = sys.argv[4] if len(sys.argv) > 4 else os.path.join(os.path.dirname(__file__), '..', 'frontend', 'public', 'dict')

POS = {'n': 'noun', 'noun': 'noun', 'v': 'verb', 'verb': 'verb', 'a': 'adjective', 's': 'adjective', 'adj': 'adjective', 'adjective': 'adjective',
       'r': 'adverb', 'adv': 'adverb', 'adverb': 'adverb', 'det': 'determiner', 'determiner': 'determiner', 'pron': 'pronoun', 'pronoun': 'pronoun',
       'prep': 'preposition', 'preposition': 'preposition', 'conj': 'conjunction', 'conjunction': 'conjunction', 'interj': 'interjection',
       'intj': 'interjection', 'interjection': 'interjection', 'num': 'number', 'phrase': 'phrase'}
pos_of = lambda p: POS.get((p or '').strip().lower().rstrip('.'))
WORD_OK = re.compile(r"^[A-Za-z][A-Za-z'\- .]{0,40}$")
DEVANAGARI = re.compile(r'[ऀ-ॿ]')

def hindi_key(s):   # identical to content.ts hindiKey / C# HindiText.Key
    d = unicodedata.normalize('NFD', s).replace('़', '').replace('ँ', 'ं')
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFC', d).replace('।', ' ').strip().lower())

NUKTA_OK = set('कखगजडढफयनर')
def clean_hindi(h):
    # FreeDict notes: {…} and the source's mismatched {…) both become a bracketed note: इक्का{ताश का) → इक्का (ताश का)
    h = re.sub(r'\{([^})]*)[})]', lambda m: ' (' + m.group(1).strip() + ') ', h.replace('~', ' ')).replace('{', ' (').replace('}', '')
    h = re.sub(r'\s+', ' ', h).strip(' ,;')
    if not h or re.search(r'[A-Za-z]', h):
        return None
    for i, ch in enumerate(h):           # a nukta may only follow क ख ग ज ड ढ फ (and rarely य न र)
        if ch == '\u093C' and (i == 0 or h[i - 1] not in NUKTA_OK):
            return None
    return h
def clean_list(hs):
    return list(dict.fromkeys(x for x in (clean_hindi(h) for h in hs) if x))
has_nukta = lambda h: '\u093C' in unicodedata.normalize('NFD', h)

def good_word(w):
    return bool(WORD_OK.match(w)) and len(w.split()) <= 3

entries = defaultdict(list)            # lower headword -> list of sense dicts
hindi_extra = defaultdict(list)        # lower headword -> hindi words (Wiktionary)
counts = {'freedict': 0, 'wordnet': 0, 'wiktionary': 0}

# ---------------------------------------------------------------- FreeDict (English -> Hindi)
ns = '{http://www.tei-c.org/ns/1.0}'
for _, el in ET.iterparse(tei_path, events=('end',)):
    if el.tag != ns + 'entry':
        continue
    orth = el.findtext(f'{ns}form/{ns}orth')
    if orth and good_word(orth.strip()):
        w = orth.strip()
        pos = pos_of(el.findtext(f'{ns}gramGrp/{ns}pos'))
        for sense in el.findall(f'{ns}sense'):
            hi = [q.text.strip() for c in sense.findall(f"{ns}cit[@type='trans']") for q in c.findall(f'{ns}quote') if q.text and q.text.strip()]
            ex = next((q.text.strip() for c in sense.findall(f"{ns}cit[@type='example']") for q in c.findall(f'{ns}quote') if q.text), None)
            hi = clean_list(hi)
            if hi:
                entries[w.lower()].append({'w': w, 'p': pos, 'h': hi[:6], 'd': None, 'x': ex, 's': [], 'a': [], 'src': 'freedict'})
                counts['freedict'] += 1
    el.clear()

# ---------------------------------------------------------------- Open English WordNet (meanings)
synsets = {}            # id -> (definition, example, [lemmas])
sense_word = {}         # sense id -> lemma
lex = []                # (lemma, pos, [(sense id, synset id, [antonym sense ids])])
with gzip.open(wn_path, 'rb') as f:
    for _, el in ET.iterparse(f, events=('end',)):
        if el.tag == 'LexicalEntry':
            lemma = el.find('Lemma')
            w, p = lemma.get('writtenForm'), lemma.get('partOfSpeech')
            senses = []
            for s in el.findall('Sense'):
                sense_word[s.get('id')] = w
                ants = [r.get('target') for r in s.findall('SenseRelation') if r.get('relType') == 'antonym']
                senses.append((s.get('id'), s.get('synset'), ants))
            lex.append((w, p, senses))
            el.clear()
        elif el.tag == 'Synset':
            synsets[el.get('id')] = (el.findtext('Definition'), el.findtext('Example'), [])
            el.clear()
for w, p, senses in lex:
    for _, syn, _ in senses:
        if syn in synsets:
            synsets[syn][2].append(w)
for w, p, senses in lex:
    if not good_word(w) or w[0].isupper() and not w.isupper():   # leave out proper names (places, people)
        continue
    for i, (sid, syn, ants) in enumerate(senses[:4]):
        d, x, members = synsets.get(syn, (None, None, []))
        if not d:
            continue
        syns = [m for m in members if m.lower() != w.lower() and good_word(m)][:6]
        antw = [sense_word[a] for a in ants if a in sense_word][:4]
        entries[w.lower()].append({'w': w, 'p': pos_of(p), 'h': [], 'd': d.strip(), 'x': x.strip().strip('"') if x else None, 's': syns, 'a': antw, 'src': 'wordnet'})
        counts['wordnet'] += 1

# ---------------------------------------------------------------- Wiktionary (Hindi -> English, reversed)
SKIP_TAGS = {'form-of', 'alt-of', 'romanization', 'misspelling', 'abbreviation', 'obsolete', 'archaic'}
def candidates(gloss, pos):
    gloss = re.sub(r'\([^)]*\)', '', gloss)
    for part in re.split(r'[;,]', gloss):
        c = part.strip().lower()
        c = re.sub(r'^(to |a |an |the )', '', c) if pos == 'verb' or c.startswith(('a ', 'an ', 'the ')) else c
        c = c.strip(' .!?')
        if c and re.match(r"^[a-z][a-z' -]{0,30}$", c) and len(c.split()) <= 3:
            yield c
with open(kaikki_path, encoding='utf-8') as f:
    for line in f:
        try:
            e = json.loads(line)
        except ValueError:
            continue
        hw = e.get('word', '')
        if not DEVANAGARI.search(hw) or len(hw) > 40:
            continue
        pos = pos_of(e.get('pos'))
        for s in e.get('senses', []):
            if s.get('form_of') or s.get('alt_of') or SKIP_TAGS & set(s.get('tags', [])):
                continue
            for g in s.get('glosses', [])[:1]:
                for c in candidates(g, pos):
                    if hw not in hindi_extra[c]:
                        hindi_extra[c].append(hw)
for w, his in hindi_extra.items():
    his = sorted(clean_list(his), key=lambda h: (has_nukta(h), len(h)))[:6]
    if not his:
        continue
    have = entries.get(w)
    if have:
        first = next((e for e in have if e['src'] == 'wordnet' and not e['h']), None)
        if first is not None:
            first['h'] = his
            first['src'] = 'wordnet'
            counts['wiktionary'] += 1
        elif not any(e['h'] for e in have):
            have.append({'w': have[0]['w'], 'p': None, 'h': his, 'd': None, 'x': None, 's': [], 'a': [], 'src': 'wiktionary'})
            counts['wiktionary'] += 1
    elif good_word(w):
        entries[w].append({'w': w, 'p': None, 'h': his, 'd': None, 'x': None, 's': [], 'a': [], 'src': 'wiktionary'})
        counts['wiktionary'] += 1

# ---------------------------------------------------------------- Hindi through synonyms
# A WordNet sense with no Hindi of its own borrows the Hindi of a synonym from the same synset (same meaning).
senses_of = defaultdict(int)
for w0, _p0, ss in lex:
    senses_of[w0.lower()] += len(ss)
# own Hindi only (FreeDict / Wiktionary), and only for words with exactly one meaning, so "blue" (sad / colour) never lends नीला
hindi_of = {k: next((e['h'] for e in v if e['h']), None) for k, v in entries.items() if senses_of.get(k, 0) == 1}
borrowed = 0
for key, rows in entries.items():
    for r in rows:
        if r['src'] == 'wordnet' and not r['h']:
            for syn in r['s']:
                h = hindi_of.get(syn.lower())
                if h:
                    r['h'] = h[:3]; borrowed += 1
                    break
counts['via_synonym'] = borrowed

# ---------------------------------------------------------------- preferred meanings for common words
ov_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dictionary-overrides.json')
if os.path.exists(ov_path):
    for w, preferred in json.load(open(ov_path, encoding='utf-8')).items():
        if w.startswith('_') or w not in entries:
            continue
        first = entries[w][0]
        first['h'] = list(dict.fromkeys(preferred + first['h']))[:6]

# ---------------------------------------------------------------- write chunks
def en_chunk(key):
    return ''.join(ch if 'a' <= ch <= 'z' else '_' for ch in key[:2])
os.makedirs(os.path.join(out, 'en'), exist_ok=True)
os.makedirs(os.path.join(out, 'hi'), exist_ok=True)
by_chunk = defaultdict(list)
hi_index = defaultdict(lambda: defaultdict(list))
for key in sorted(entries):
    rows = entries[key]
    by_chunk[en_chunk(key)].extend(rows)
    for r in rows:
        for h in r['h']:
            k = hindi_key(h)
            if k and rows[0]['w'] not in hi_index[format(ord(k[0]), '04x')][k]:
                hi_index[format(ord(k[0]), '04x')][k].append(rows[0]['w'])
for name, rows in by_chunk.items():
    with open(os.path.join(out, 'en', name + '.json'), 'w', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, separators=(',', ':'))
for name, idx in hi_index.items():
    with open(os.path.join(out, 'hi', name + '.json'), 'w', encoding='utf-8') as f:
        json.dump({k: v[:12] for k, v in idx.items()}, f, ensure_ascii=False, separators=(',', ':'))
meta = {'entries': len(entries), 'sources': [
    {'name': 'FreeDict English–Hindi 1.6', 'licence': 'GPL-2.0-or-later', 'url': 'https://freedict.org/', 'entries': counts['freedict']},
    {'name': 'Open English WordNet 2024', 'licence': 'CC BY 4.0', 'url': 'https://en-word.net/', 'entries': counts['wordnet']},
    {'name': 'Wiktionary (Hindi entries, via kaikki.org)', 'licence': 'CC BY-SA 4.0', 'url': 'https://kaikki.org/dictionary/Hindi/', 'entries': counts['wiktionary']},
]}
with open(os.path.join(out, 'meta.json'), 'w', encoding='utf-8') as f:
    json.dump(meta, f, ensure_ascii=False, indent=1)
print(f"{len(entries)} headwords; {counts}; {len(by_chunk)} en chunks, {len(hi_index)} hi chunks -> {os.path.abspath(out)}")
