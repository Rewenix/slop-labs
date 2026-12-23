import { Vector3 } from './vendor/three.module.min.js';

const $ = s => document.querySelector(s);

// Positions are in the rest coordinates of each rigid piece.
export function anatomyGuide(crab,camera) {
  const panel = $('#detail'), layer = $('#markers');
  const body = crab.meshes[0];
  const left = crab.sides[0], right = crab.sides[1];
  const rigidMesh = group => group.children.find(child=>child.isMesh);
  const items = [
    {
      title:'Carapace', point:[.25,1.71,-.19], mesh:body, offset:[20,-105], normal:[0,1,0],
      text:'The hard upper shell protects the gills and internal organs. Nine rounded lobes on each side give the edge its pie-crust shape.'
    },
    {
      title:'Walking legs', point:[2.68,1.47,-.405], mesh:body, offset:[79,-70], normal:[1,1,.2],
      text:'Four pairs of walking legs carry the crab sideways. The sharp tips grip rock, while fine sensory hairs detect movement in the water.'
    },
    {
      title:'Compound eye', point:[-.42,1.23,1.433], mesh:rigidMesh(left.stalk), offset:[-123,-27], normal:[0,.24,1],
      text:'Each eye sits on a short movable stalk. Thousands of tiny lenses give the crab a wide field of view and help it detect motion.'
    },
    {
      title:'Claw', point:[-1.785,1.202,2.38], mesh:rigidMesh(left.hand), offset:[-87,56], normal:[-1,.55,1],
      text:'The thick palm houses powerful muscles. They pull the movable finger against the fixed one, crushing hard prey such as mussels.'
    },
    {
      title:'Movable finger', point:[.933,1.46,2.628], mesh:rigidMesh(right.jaw), offset:[53,69], normal:[.25,.55,1],
      text:'The curved upper finger is called the dactyl. Tap the claw to see it pivot at the hinge near the base of the black tip.'
    },
    {
      title:'Abdomen', point:[0,.35,.08], mesh:body, offset:[-98,36], normal:[0,-1,0],
      text:'The segmented abdomen folds tightly against the underside of the body. In females it forms a broad flap that shelters the eggs.'
    }
  ];
  let selected = null;
  function dismiss() {
    if (!selected) return false;
    selected.button.setAttribute('aria-pressed','false');
    selected = null;
    panel.hidden = true;
    $('.title').hidden = false;
    return true;
  }
  for (const item of items) {
    const button = document.createElement('button');
    button.className = 'marker';
    button.setAttribute('aria-label',item.title);
    button.setAttribute('aria-pressed','false');
    button.innerHTML = '<i></i><span></span>';
    button.querySelector('span').textContent = item.title;
    button.addEventListener('click',()=>{
      const wasSelected = selected===item;
      dismiss();
      if (wasSelected) return;
      selected = item;
      button.setAttribute('aria-pressed','true');
      $('#detail h2').textContent = item.title;
      $('#detail p').textContent = item.text;
      panel.hidden = false;
      $('.title').hidden = true;
    });
    layer.append(button);
    item.button = button;
    item.position = new Vector3(...item.point);
  }
  $('#close').onclick = () => {
    selected?.button.focus({preventScroll:true});
    dismiss();
  };
  const pos = new Vector3(), direction = new Vector3();
  return {
    get enabled() { return !layer.hidden; },
    toggle(on) {
      layer.hidden = !on;
      $('#anatomy').setAttribute('aria-pressed',String(on));
      dismiss();
    },
    dismiss,
    update(width,height) {
      const small = width<830 || height<640;
      const scale = Math.min(1,height/850,width/1270);
      direction.copy(camera.position).sub(new Vector3(0,.625,.03)).normalize();
      const labels = [];
      for (const item of items) {
        const {button,mesh,offset,normal} = item;
        pos.copy(item.position).applyMatrix4(mesh.matrixWorld).project(camera);
        const x = (pos.x+1)*width/2, y = (1-pos.y)*height/2;
        const facing = direction.x*normal[0]+direction.y*normal[1]+direction.z*normal[2];
        const hide = facing < .08 || x<15 || x>width-15 || y<55 || y>height-62;
        button.hidden = hide;
        if (hide) continue;
        button.style.left = x+'px';
        button.style.top = y+'px';
        if (small) continue;
        const dx = offset[0]*scale, dy = offset[1]*scale;
        const label = button.querySelector('span');
        const lx=x+dx+(dx<0?-1:1)*label.offsetWidth*.5, ly=y+dy;
        const crowded = labels.some(([a,b])=>Math.abs(a-lx)<131 && Math.abs(b-ly)<36);
        const fold = crowded || lx<80 || lx>width-80 || ly<90 || ly>height-110;
        button.classList.toggle('fold',fold);
        if (!fold) labels.push([lx,ly]);
        label.style.transform = 'translate('+(dx<0?'-100%':'0')+',-50%) translate('+dx+'px,'+dy+'px)';
        const stem = button.querySelector('i');
        stem.style.width = Math.hypot(dx,dy)+'px';
        stem.style.transform = 'rotate('+Math.atan2(dy,dx)+'rad)';
      }
    }
  };
}
