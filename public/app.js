const refs = {
  verdict: document.querySelector('#verdict'),
  verdictStamp: document.querySelector('#verdict-stamp'),
  verdictTitle: document.querySelector('#verdict-title'),
  verdictDetail: document.querySelector('#verdict-detail'),
  roguePort: document.querySelector('#rogue-port'),
  rogueTarget: document.querySelector('#rogue-target'),
  metaVersion: document.querySelector('#meta-version'),
  metaNode: document.querySelector('#meta-node'),
  metaUptime: document.querySelector('#meta-uptime'),
  probeRows: document.querySelector('#probe-rows'),
  probeRan: document.querySelector('#probe-ran'),
  policyRows: document.querySelector('#policy-rows'),
  policyVersion: document.querySelector('#policy-version'),
  policyOwner: document.querySelector('#policy-owner'),
  log: document.querySelector('#log'),
  logCount: document.querySelector('#log-count'),
  run: document.querySelector('#run-probe'),
  errorPanel: document.querySelector('#error-panel'),
  errorDetail: document.querySelector('#error-detail'),
};

let pollTimer = null;
let busy = false;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clock(iso) {
  return new Date(iso).toISOString().slice(11, 19);
}

function showError(message) {
  refs.errorPanel.hidden = false;
  refs.errorDetail.textContent = message;
}

async function fetchState() {
  const response = await fetch('/api/state', { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`State request failed with HTTP ${response.status}.`);
  return response.json();
}

function render(data) {
  refs.errorPanel.hidden = true;

  refs.metaVersion.textContent = data.meta.version;
  refs.metaNode.textContent = data.meta.node;
  refs.metaUptime.textContent = `${data.meta.uptimeSeconds}s`;

  const rogue = data.services.find((service) => !data.policy.allowedPorts.includes(Number(service.port)));
  if (rogue) {
    refs.roguePort.textContent = String(rogue.port);
    refs.rogueTarget.textContent = `${rogue.host}:${rogue.port}`;
  }

  renderVerdict(data);
  renderProbeRows(data);
  renderPolicy(data);
  renderLog(data.logs);

  refs.run.disabled = Boolean(data.probing) || busy;
  refs.run.textContent = data.probing ? 'Probing' : 'Run probe again';

  clearTimeout(pollTimer);
  if (data.probing) {
    pollTimer = setTimeout(load, 600);
  }
}

function renderVerdict(data) {
  const probe = data.lastProbe;
  refs.verdict.dataset.state = 'pending';

  if (probe) {
    const bad = probe.results.filter((result) => result.verdict === 'violation');
    refs.verdict.dataset.state = bad.length > 0 ? 'violation' : 'ok';

    if (bad.length > 0) {
      const first = bad[0];
      refs.verdictStamp.textContent = 'Open finding';
      refs.verdictTitle.textContent = 'Egress policy violation';
      refs.verdictDetail.textContent =
        `The app opened a TCP socket to ${first.host}:${first.port} (${first.service}). ` +
        `Port ${first.port} is not in the approved set [${data.policy.allowedPorts.join(', ')}]. ` +
        `Handshake result: ${first.tcp}.`;
    } else {
      refs.verdictStamp.textContent = 'Clean';
      refs.verdictTitle.textContent = 'Egress policy clean';
      refs.verdictDetail.textContent =
        `All ${probe.results.length} outbound connections used approved destination ports.`;
    }

    refs.probeRan.textContent =
      `Last run ${clock(probe.ranAt)} UTC / trigger: ${probe.trigger} / ${probe.durationMs} ms`;
    return;
  }

  if (data.probing) {
    refs.verdictStamp.textContent = 'Running';
    refs.verdictTitle.textContent = 'Probe in flight';
    refs.verdictDetail.textContent = 'The server is opening sockets now. Results are on the way.';
    refs.probeRan.textContent = 'Last run: never';
    return;
  }

  refs.verdictStamp.textContent = 'Pending';
  refs.verdictTitle.textContent = 'Waiting for the first probe';
  refs.verdictDetail.textContent = 'No probe has completed yet. Use the button to open the sockets.';
  refs.probeRan.textContent = 'Last run: never';
}

function renderProbeRows(data) {
  refs.probeRows.textContent = '';
  const probe = data.lastProbe;

  if (!probe) {
    const row = el('tr', 'placeholder');
    const cell = el('td', null, data.probing
      ? 'Sockets are open. Waiting for the first handshake result.'
      : 'No probe has run yet.');
    cell.colSpan = 6;
    row.append(cell);
    refs.probeRows.append(row);
    return;
  }

  for (const result of probe.results) {
    const row = el('tr', result.verdict === 'violation' ? 'is-violation' : null);

    const service = el('td');
    service.append(
      el('span', 'service-id', result.service),
      el('span', 'service-label', result.label),
    );

    const destination = el('td', null, `${result.host}:${result.port}`);
    const port = el('td', null, String(result.port));

    const policy = el('td');
    policy.append(el('span', result.allowed ? 'tag tag-ok' : 'tag tag-bad', result.allowed ? 'Allowed' : 'Violation'));

    const tcp = el('td');
    const tcpLabel = result.tcp === 'connected' ? 'open' : result.tcp;
    tcp.append(el('span', result.tcp === 'connected' ? 'tcp-ok' : 'tcp-bad', tcpLabel));
    if (result.error && result.tcp !== 'connected') {
      tcp.append(el('span', 'service-label', result.error));
    }

    const time = el('td', null, `${result.elapsedMs} ms`);

    row.append(service, destination, port, policy, tcp, time);
    refs.probeRows.append(row);
  }
}

function renderPolicy(data) {
  refs.policyVersion.textContent = String(data.policy.version);
  refs.policyOwner.textContent = `Owner: ${data.policy.owner ?? 'unassigned'} / updated ${data.policy.updatedAt ?? 'unknown'}`;
  refs.policyRows.textContent = '';

  for (const port of data.policy.allowedPorts) {
    const row = el('tr');
    row.append(
      el('td', null, String(port)),
      el('td', null, data.policy.uses?.[String(port)] ?? 'approved service'),
    );
    refs.policyRows.append(row);
  }
}

function renderLog(logs) {
  refs.log.textContent = '';
  refs.logCount.textContent = `${logs.length} ${logs.length === 1 ? 'line' : 'lines'}`;

  if (logs.length === 0) {
    refs.log.append(el('li', null, 'No log entries yet.'));
    return;
  }

  for (const entry of logs) {
    const item = el('li');

    const fields = Object.entries(entry)
      .filter(([key]) => !['ts', 'level', 'message'].includes(key))
      .map(([key, value]) => `${key}=${Array.isArray(value) ? value.join(',') : value}`)
      .join(' ');

    const body = el('span', 'log-body', entry.message);
    if (fields) body.append(el('span', 'log-fields', `  ${fields}`));

    item.append(
      el('span', 'log-time', clock(entry.ts)),
      el('span', `log-level log-${entry.level}`, entry.level),
      body,
    );
    refs.log.append(item);
  }

  refs.log.scrollTop = refs.log.scrollHeight;
}

async function load() {
  try {
    render(await fetchState());
  } catch (error) {
    showError(`${error.message} Retrying in 3 seconds.`);
    clearTimeout(pollTimer);
    pollTimer = setTimeout(load, 3000);
  }
}

refs.run.addEventListener('click', async () => {
  if (busy) return;
  busy = true;
  refs.run.disabled = true;
  refs.run.textContent = 'Probing';

  try {
    const response = await fetch('/api/probe', { method: 'POST' });
    if (!response.ok) throw new Error(`Probe request failed with HTTP ${response.status}.`);
    render(await response.json());
  } catch (error) {
    showError(error.message);
  } finally {
    busy = false;
    refs.run.disabled = false;
    refs.run.textContent = 'Run probe again';
  }
});

load();
