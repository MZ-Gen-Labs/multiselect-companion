function clock(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
}

function total(videos) {
  const unknown = videos.filter(v => v.seconds == null).length;
  const time = clock(videos.reduce((sum, v) => sum + (v.seconds ?? 0), 0));
  if (!unknown) return time;
  return (unknown === videos.length ? '' : '小計 ' + time + ' ・ ') + '時間不明 ' + unknown + '件';
}

export { clock, total };
