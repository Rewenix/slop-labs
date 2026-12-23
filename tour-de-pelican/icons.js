const flat=(d,fill='currentColor')=>'<path fill="'+fill+'" d="'+d+'"/>';
const pen=(d,w=4,color='currentColor')=>'<path d="'+d+'" stroke="'+color+'" stroke-width="'+w+'" fill="none"/>';
const outline=(d,fill,weight=2.8,color='#10284c')=>'<path d="'+d+'" fill="'+fill+'" stroke="'+color+'" stroke-width="'+weight+'"/>';
const star='M22 5Q24 1 26 5L31.2 15.8 43.2 17.5Q47.4 18.1 44.4 21.3L35.8 29.8 37.8 41.8Q38.5 46 34.6 44L24 38.3 13.4 44Q9.5 46 10.2 41.8L12.2 29.8 3.6 21.3Q.6 18.1 4.8 17.5L16.8 15.8Z';
const heart='M24 43C21 42 3 30 3 17C3 4 18 2 24 12C30 2 45 4 45 17C45 30 27 42 24 43Z';
const helm='M3 30C1 16 11 5 25 5Q43 6 43 23L46 27Q40 30 29 30L23 38Q21 42 15 39L6 35Q3 34 3 30Z';
const speaker=flat('M5 15H12L22 6Q26 3 26 9V39Q26 44 22 42L12 33H5Q2 33 2 30V18Q2 15 5 15Z');
const data={
  players:flat('M13 21a8 8 0 1 1 0-16 8 8 0 1 1 0 16ZM1 39Q1 24 13 24Q25 24 25 39Q25 43 21 43H5Q1 43 1 39Z')+flat('M35 21a8 8 0 1 1 0-16 8 8 0 1 1 0 16ZM25 28Q29 24 35 24Q47 24 47 39Q47 43 43 43H28Q31 36 25 28Z'),
  camera:flat('M5 12H13L17 6H31L35 12H43Q47 12 47 17V37Q47 42 43 42H5Q1 42 1 37V17Q1 12 5 12Z')+pen('M24 15.5A10 10 0 1 1 23.99 15.5Z',4,'#ffffe8')+flat('M37 16H42V20H37Z','#ffcb27'),
  save:pen('M24 5V31 M12 20L24 32L36 20 M6 30V42H42V30',5.5),
  play:flat('M9 8C9 3 13 1 17 4L43 20C47 22.5 47 26 43 28.5L17 44C13 47 9 45 9 40Z'),
  bell:flat('M5 33L10 28V18Q10 5 23 5Q38 5 38 18V28L44 33Q46 37 42 37H7Q2 37 5 33Z')+flat('M17 40H31Q25 51 17 40Z')+pen('M4 20Q1 14 5 8M44 20Q47 15 43 8',2.5),
  medal:outline('M5 3H20L30 21L18 26Z','#16aff1',2.2)+outline('M29 3H43L30 26L18 21Z','#fe3e44',2.2)+outline('M24 15A15.5 15.5 0 1 1 23.99 15Z','#ffba13',2.8)+outline('M24 19A11.4 11.4 0 1 1 23.99 19Z','#ffe746',1.8,'#e58b0b')+flat('M24 21L26.8 27.1L34 28.1L28.6 32.4L30 39L24 35.6L18 39L19.6 32.4L14 28.1L21 27.1Z','#ec8e0c'),
  sound:speaker+pen('M32 16Q39 24 32 32 M38 9Q51 24 38 39',4.5),
  muted:speaker+pen('M32 17L45 31M45 17L32 31',4.5,'#ec3d4d'),
  help:flat('M7 16Q7 3 24 3C43 3 45 20 33 26L28 29V32H19V27Q19 24 25 20C31 16 30 11 24 11Q17 11 17 17ZM18 40C18 33 29 33 29 40C29 47 18 47 18 40Z'),
  screen:pen('M6 17V6H17M31 6H42V17M6 31V42H17M31 42H42V31',5.5),
  shrink:pen('M16 5V16H5M32 5V16H43M16 43V32H5M32 43V32H43',5.5),
  close:pen('M10 10L38 38M38 10L10 38',7),
  pause:flat('M7 8Q7 5 10 5H17Q20 5 20 8V40Q20 43 17 43H10Q7 43 7 40ZM28 8Q28 5 31 5H38Q41 5 41 8V40Q41 43 38 43H31Q28 43 28 40Z'),
  restart:pen('M9 17A17 17 0 1 1 9 32',6)+flat('M4 5L4 22L21 19Z'),
  home:flat('M3 21L21 5Q24 2 27 5L45 21Q48 24 44 25H40V41Q40 44 37 44H29V30H19V44H11Q8 44 8 41V25H4Q0 24 3 21Z'),
  tick:pen('M6 23L19 36L42 11',7),
  flag:pen('M9 43L9 6',5)+flat('M10 6C20 1 25 11 42 6V29C25 34 20 24 10 29Z'),
  lock:pen('M13 21V15C13 1 35 1 35 15V21',6)+flat('M9 18H39Q42 18 42 22V40Q42 44 38 44H10Q6 44 6 40V22Q6 18 9 18Z')+flat('M22 33C16 26 32 26 26 33L27 38H21Z','#fff7db'),
  star:outline(star,'#ffd12b')+flat('M24 8L19 20L8 21L19 23Z','#fff6a5')+flat('M15 38L24 33L34 39L32 29L40 21L29 28L24 23Z','#ff9228'),
  empty:outline(star,'#c7d7e0',2.4,'#627b96'),
  heart:outline(heart,'#ff334d',3)+flat('M5 18Q10 29 24 34Q39 27 43 18C42 30 24 41 24 41C16 36 7 28 5 18','#c61544')+pen('M9 17Q10 12 15 12',3.3,'#fff6f1'),
  dead:outline(heart,'#16346199',3,'#e1f3ff'),
  helmet:outline(helm,'#16d5d9')+flat('M4.6 27Q18 32 27 23Q35 18 41 20L44 26L28 28L21 37Q18 40 7 34Z','#0088aa')+flat('M16 8Q30 8 35 23L40 23Q35 3 16 8','#fffbe1')+pen('M6 34Q21 31 26 24L42 22M12 19L16 17M10 24L14 22',2.8)+outline('M19 32A3 3 0 1 0 19 26A3 3 0 1 0 19 32Z','#ffe696',2),
  map:outline('M4 13L16 7L31 12L43 7L46 35L33 41L18 36L3 41Z','#ffda7c')+flat('M5 35L6 15L15 10L17 33L26 25L31 15L33 25L41 15L44 33L33 39L18 34Z','#44cfcd')+pen('M16 10L18 35M31 13L33 38',2,'#18496a')+pen('M9 27L13 22L18 23L24 19',2.8,'#fff9ce')+outline('M30 25Q21 17 21 11A9 9 0 0 1 39 11Q39 17 30 25Z','#ff4b3b',2.4)+flat('M30 15A3.5 3.5 0 1 0 30 8A3.5 3.5 0 1 0 30 15Z','#fff8e6'),
  music:flat('M13 10L41 3V33C41 42 25 45 25 36C25 31 31 28 35 29V15L19 19V37C19 46 3 49 3 40C3 35 9 32 13 33Z'),
  infinity:pen('M24 24C10 2 0 16 4 28S19 32 24 24C38 2 48 16 44 28S29 32 24 24Z',5),
  flip:pen('M14 39A18 18 0 1 1 35 38',5)+flat('M44 40L28 43L29 27Z'),
  wing:flat('M42 6Q26 11 8 23Q1 29 8 37C18 48 33 39 36 29L25 31Q39 23 42 17L25 23Q40 14 42 6Z'),
  trophy:flat('M10 4H38V8H47Q47 27 32 27L27 31V37H35V44H13V37H21V31L16 27Q1 27 1 8H10ZM10 13H6Q7 19 12 21ZM38 13L36 21Q41 19 42 13Z')
};
export const icon=(name,cls='')=>'<svg class="icon '+cls+'" aria-hidden="true" viewBox="0 0 48 48" stroke-linecap="round" stroke-linejoin="round" fill-rule="evenodd">'+(data[name]||'')+'</svg>';
export function populate(el){
  for(const node of el.querySelectorAll('[data-icon]'))node.innerHTML=icon(node.dataset.icon);
}
