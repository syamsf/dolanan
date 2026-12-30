/** For the page of a pretend phone, which joins by the server and answers the offer of a direct line, as the app does. `dead`: nothing goes by the direct line any more, and nobody is told. `relay`: it is somewhere else, and only finds a way by the relay. */
export const PHONE = (key: string, room: string, name = 'Ann', relay = false): string => `(() => {
  const p = window.p = { got: [], direct: false, dead: false, n: 0, line: null };
  const pong = (m, say) => say(JSON.stringify({ type: 'pong', id: m.id, h0: m.h0, p: performance.now() }));
  const ws = p.ws = new WebSocket(location.origin.replace('http', 'ws') + '/ws?key=${key}');
  ws.onopen = () => ws.send(JSON.stringify({ type: 'join', v: 4, room: '${room}', name: '${name}', clientId: 'direct-${name}', device: { model: 'Browser', android: '0', app: '1.24' } }));
  ws.onmessage = async (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'joined') ws.send('{"type":"ready"}');
    else if (m.type === 'ping') setTimeout(() => pong(m, (x) => ws.send(x)), 90); // a far server
    else if (m.type === 'relay') p.pass = m;
    else if (m.type === 'direct') {
      const pc = new RTCPeerConnection(p.pass ? { iceServers: [{ urls: 'turn:' + p.pass.ip + ':' + p.pass.port + '?transport=udp', username: p.pass.user, credential: p.pass.pass }], iceTransportPolicy: ${relay} ? 'relay' : 'all' } : {});
      pc.ondatachannel = ({ channel }) => { p.line = channel; channel.onmessage = (d) => { if (p.dead) return; p.direct = true; const x = JSON.parse(d.data); if (x.type === 'ping') pong(x, (y) => channel.send(y)); else p.got.push(['direct', x]); }; };
      await pc.setRemoteDescription({ type: 'offer', sdp: m.sdp.split('\\r\\n').filter((l) => !l.startsWith('a=candidate') || (p.pass && l.includes(' ' + p.pass.ip + ' ') && l.includes(' typ relay'))).join('\\r\\n') }); // as the app: it learns the address from the first packet
      await pc.setLocalDescription();
      for (const end = Date.now() + 2000; pc.iceGatheringState !== 'complete' && Date.now() < end;) await new Promise((r) => setTimeout(r, 20));
      ws.send(JSON.stringify({ type: 'direct', id: m.id, sdp: pc.localDescription.sdp }));
    } else p.got.push(['server', m]);
  };
  // Both ways, as the app does; the server's copy comes so many ms later.
  p.pick = (team, later) => { const raw = JSON.stringify({ type: 'pickTeam', team, n: ++p.n }); if (p.line && !p.dead) p.line.send(raw); setTimeout(() => ws.send(raw), later); };
})()`;
