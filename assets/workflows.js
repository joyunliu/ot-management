(function(root) {
  const zone = 'Asia/Taipei';
  function today(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit' }).format(now);
  }
  function addDays(date, days) {
    const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0,10);
  }
  function week(offset = 0, now = new Date()) {
    const date = today(now), day = new Date(`${date}T12:00:00Z`).getUTCDay();
    const start = addDays(date, -((day + 6) % 7) + offset * 7);
    return Array.from({length:7}, (_, i) => addDays(start, i));
  }
  function weekGroups(cases, appts, dates) {
    const byId = new Map(cases.map(c => [c.id, c]));
    return dates.map(date => ({ date, appointments: appts.filter(a => a.date === date && a.status !== 'cancelled' && byId.has(a.caseId))
      .sort((a,b) => a.time.localeCompare(b.time)).map(a => ({...a, case:byId.get(a.caseId)})) }));
  }
  function eventTime(event) {
    if (!event.start?.dateTime || !event.end?.dateTime) return null;
    const start = new Date(event.start.dateTime), end = new Date(event.end.dateTime);
    if (!Number.isFinite(+start) || !Number.isFinite(+end) || end <= start) return null;
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone:zone, year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(start);
    const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
    return {date:`${p.year}-${p.month}-${p.day}`, time:`${p.hour}:${p.minute}`, duration:Math.round((end-start)/60000)};
  }
  function mappingKey(calendarId, event) { return JSON.stringify([calendarId, event.recurringEventId || event.id]); }
  function suggestedCases(event, cases, mappings, calendarId) {
    const saved = mappings[mappingKey(calendarId,event)];
    if (saved) return saved.filter(id => cases.some(c => c.id === id));
    const hits = cases.filter(c => c.status !== 'pause' && c.name && (event.summary || '').includes(c.name));
    // Multiple name matches need explicit selection, never infer group attendance.
    return hits.length === 1 ? [hits[0].id] : [];
  }
  function importPlan(events, calendarId, selections, appts, cases, feeFor) {
    const operations = [], claimed = new Set();
    for (const event of events) {
      const linked = appts.filter(a => a.googleCalendarId === calendarId && a.googleEventId === event.id);
      if (event.status === 'cancelled') {
        linked.filter(a=>a.status === 'upcoming').forEach(a=>operations.push({action:'remove', previous:a, event}));
        continue;
      }
      const timing = eventTime(event);
      if (!timing) continue;
      const ids = [...new Set(selections[event.id] || [])].filter(id=>cases.some(c=>c.id===id));
      for (const caseId of ids) {
        const existing = linked.find(a=>a.caseId===caseId);
        if (existing?.status === 'done') continue;
        const matches = appts.filter(a => !a.googleEventId && !claimed.has(a.id) && a.caseId===caseId && a.date===timing.date && a.time===timing.time && a.status==='upcoming');
        // Never add another appointment when a completed/manual appointment already occupies this slot.
        if (!existing && appts.some(a=>a.caseId===caseId && a.date===timing.date && a.time===timing.time && a.status==='done')) continue;
        if (!existing && matches.length > 1) continue;
        const previous = existing || matches[0];
        if (previous) claimed.add(previous.id);
        const type = previous?.type || (ids.length > 1 ? 'group' : 'individual');
        const slot = [0,6].includes(new Date(`${timing.date}T12:00:00Z`).getUTCDay()) || timing.time >= '18:00' ? 'ew' : 'day';
        const next = {...(previous || {}), ...timing, caseId, googleCalendarId:calendarId, googleEventId:event.id,
          type, groupSize:previous?.groupSize || ids.length, timeSlot:previous?.timeSlot || slot,
          status:previous?.status || 'upcoming', fee:previous?.fee ?? feeFor(type,ids.length,slot),
          note:previous?.note || '', recurring:event.recurringEventId?'weekly':'once', recurringId:previous?.recurringId || ''};
        if (!previous || ['date','time','duration','googleCalendarId','googleEventId'].some(k=>previous[k]!==next[k])) {
          operations.push({action:previous?'update':'add', previous, next, event});
        }
      }
    }
    return operations;
  }
  root.OTWorkflows = {today,addDays,week,weekGroups,eventTime,mappingKey,suggestedCases,importPlan};
})(globalThis);
