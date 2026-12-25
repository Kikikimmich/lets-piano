// An elementary five-finger exercise, created for this app. No third-party score or recording.
const patterns = [[60,62,64,65],[67,65,64,62],[60,64,67,64],[62,65,69,65],[64,65,67,69],[67,64,62,60],[62,64,65,62],[60,64,67,60]];
const names = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
function pitch(midi: number) {
  const step = names[[0,2,4,5,7,9,11].indexOf(midi % 12)];
  return `<pitch><step>${step}</step><octave>${Math.floor(midi / 12) - 1}</octave></pitch>`;
}
export const exerciseXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0"><work><work-title>Morning, slowly.</work-title></work><identification><creator type="composer">P&amp;NO · 五指练习</creator></identification>
<defaults><scaling><millimeters>7</millimeters><tenths>40</tenths></scaling></defaults>
<part-list><score-part id="P1"><part-name>Piano</part-name><part-abbreviation>Pno.</part-abbreviation><score-instrument id="I1"><instrument-name>Piano</instrument-name></score-instrument><midi-instrument id="I1"><midi-channel>1</midi-channel><midi-program>1</midi-program></midi-instrument></score-part></part-list><part id="P1">
${patterns.map((pattern, i) => `<measure number="${i+1}">
${i === 0 ? '<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes><direction placement="above"><direction-type><words font-style="italic">Andante, con calma</words></direction-type><sound tempo="80"/></direction><direction placement="below"><direction-type><dynamics><p/></dynamics></direction-type><staff>1</staff></direction>' : ''}
${i === 4 ? '<print new-system="yes"/>' : ''}
${pattern.map(m => `<note>${pitch(m)}<duration>1</duration><voice>1</voice><type>quarter</type><stem>up</stem><staff>1</staff></note>`).join('')}
<backup><duration>4</duration></backup>
${[i % 4 === 1 ? 41 : i % 4 === 3 ? 43 : 48, i % 4 === 1 ? 48 : i % 4 === 3 ? 50 : 55].map(m => `<note>${pitch(m)}<duration>2</duration><voice>2</voice><type>half</type><stem>up</stem><staff>2</staff></note>`).join('')}
${i === 7 ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>' : ''}</measure>`).join('')}
</part></score-partwise>`;
