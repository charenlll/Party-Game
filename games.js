'use strict';

const selector = document.querySelector('#character');
const portrait = document.querySelector('#lobby-portrait');
const play = document.querySelector('#play');
const status = document.querySelector('#library-status');
const profiles = new Map();
const online = !['127.0.0.1','localhost','[::1]'].includes(location.hostname);
const sampleId = '6cb5667f-1035-4df8-a00e-299d50bc1d5a';

function selectCharacter() {
  const character = profiles.get(selector.value);
  if (!character) return;
  portrait.src = character.resources.portrait.url;
  portrait.hidden = false;
  play.href = (online ? 'builds/party-sort-preview/index.html' : '/soko-sort/') + '?character=' + encodeURIComponent(character.id) + '&from=workshop';
  play.removeAttribute('aria-disabled');
  try { localStorage.setItem('garden-sort-character',character.id); } catch {}
}

async function loadCharacters() {
  try {
    const response = await fetch(online ? 'catalog.json' : '/api/characters');
    if (!response.ok) throw Error('角色库加载失败');
    for (const character of (await response.json()).characters) {
      if (!character.resources?.portrait || !character.resources?.motion?.walk) continue;
      profiles.set(character.id,character);
      selector.add(new Option(character.name,character.id));
    }
    if (!profiles.size) throw Error('角色库暂无可试玩角色');
    let saved;
    try { saved = localStorage.getItem('garden-sort-character'); } catch {}
    if (profiles.has(saved)) selector.value = saved;
    else if (profiles.has(sampleId)) selector.value = sampleId;
    selector.disabled = false;
    status.textContent = '';
    selectCharacter();
  } catch (error) {
    status.textContent = error.message;
  }
}

selector.addEventListener('change',selectCharacter);
loadCharacters();
