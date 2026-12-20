/* global d3 */

const COLORS = {
  Design: '#8e7bea',
  Development: '#64b3e8',
  Arts: '#e0ba68',
  Science: '#a6db51'
};

const ROLE_NAMES = Object.keys(COLORS);

function parseRoles(value) {
  return (value || '')
    .split(',')
    .map(role => role.trim())
    .filter(Boolean)
    .map(role => ROLE_NAMES.find(name => name.toLowerCase() === role.toLowerCase()))
    .filter(Boolean);
}

function parseBoolean(value, defaultValue = false) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return defaultValue;
  }
  return ['true', 'yes', '1', 'si', 'sí'].includes(String(value).trim().toLowerCase());
}

function parseOverlay(value) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  const setting = String(value).trim().toLowerCase();
  return !['no', 'false', '0', 'below'].includes(setting);
}

function parseOpacity(value) {
  const opacity = Number(value);
  return Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1;
}

function autoOrder(data, roles) {
  const orderedProjects = data.map((project, index) => ({ project, index }));
  const orderedRoles = roles.map(role => ({ role, index: roles.indexOf(role) }));

  for (let pass = 0; pass < 6; pass += 1) {
    orderedProjects.forEach(item => {
      const positions = item.project.roles.map(role => {
        const roleItem = orderedRoles.find(candidate => candidate.role === role);
        return roleItem ? roleItem.index : 0;
      });
      item.position = positions.length
        ? positions.reduce((sum, position) => sum + position, 0) / positions.length
        : item.index;
    });
    orderedProjects.sort((a, b) => a.position - b.position);
    orderedProjects.forEach((item, index) => {
      item.index = index;
    });

    orderedRoles.forEach(item => {
      const positions = orderedProjects
        .filter(projectItem => projectItem.project.roles.includes(item.role))
        .map(projectItem => projectItem.index);
      item.position = positions.length
        ? positions.reduce((sum, position) => sum + position, 0) / positions.length
        : item.index;
    });
    orderedRoles.sort((a, b) => a.position - b.position);
    orderedRoles.forEach((item, index) => {
      item.index = index;
    });
  }

  return {
    projects: orderedProjects.map(item => item.project),
    roles: orderedRoles.map(item => item.role)
  };
}

function ProjectGraph(selector, csvUrl) {
  const root = document.querySelector(selector);
  if (!root) {
    throw new Error(`ProjectGraph: selector "${selector}" did not match an element.`);
  }

  root.innerHTML = '<p class="graph-status">Loading projects…</p>';

  d3.csv(csvUrl).then(rows => {
    const data = rows.map((row, index) => ({
      name: row.Project,
      image: row.Image,
      link: row.Link,
      roles: parseRoles(row.Roles),
      show: parseBoolean(row.Show, true),
      displayName: parseBoolean(row['Display name'], true),
      overlay: parseOverlay(row.Overlay) ?? parseBoolean(row['Display name'], true),
      titleOpacity: parseOpacity(row.TitleOpacity),
      index
    })).filter(project => project.show && project.name && project.link && project.roles.length);

    const ordered = autoOrder(data, ROLE_NAMES);
    render(ordered.projects, ordered.roles);
  }).catch(error => {
    console.error(error);
    root.innerHTML = '<p class="graph-status">Projects could not be loaded. Please serve this page over HTTP.</p>';
  });

  function render(data, roles) {
    root.innerHTML = '';
    const canvas = document.createElement('div');
    canvas.className = 'graph-canvas';

    const roleColumn = document.createElement('div');
    roleColumn.className = 'roles-column';

    const projectColumn = document.createElement('div');
    projectColumn.className = 'projects-column';

    roles.forEach(role => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'role';
      button.dataset.role = role;
      button.style.setProperty('--role-color', COLORS[role]);
      button.textContent = role;
      button.addEventListener('mouseenter', () => highlightRole(role));
      button.addEventListener('mouseleave', clearHighlight);
      button.addEventListener('focus', () => highlightRole(role));
      button.addEventListener('blur', clearHighlight);
      roleColumn.append(button);
    });

    data.forEach(project => {
      const card = document.createElement('article');
      card.className = 'project-card';
      card.dataset.project = project.index;
      card.dataset.roles = project.roles.join(',');
      if (project.overlay) {
        card.classList.add('project-card--overlay');
      }
      card.style.setProperty('--title-opacity', project.titleOpacity);

      const link = document.createElement('a');
      link.href = project.link;
      link.target = '_top';
      link.rel = 'noopener';
      link.setAttribute('aria-label', `Open ${project.name}`);

      if (project.image) {
        const image = document.createElement('img');
        image.src = project.image;
        image.alt = '';
        image.loading = 'lazy';
        image.addEventListener('error', () => {
          image.replaceWith(makePlaceholder(project.name));
        });
        link.append(image);
      } else {
        link.append(makePlaceholder(project.name));
      }

      if (project.displayName) {
        const title = document.createElement('h3');
        title.textContent = project.name;
        link.append(title);
      }
      card.append(link);

      card.addEventListener('mouseenter', () => highlightProject(project));
      card.addEventListener('mouseleave', clearHighlight);
      card.addEventListener('focusin', () => highlightProject(project));
      card.addEventListener('focusout', clearHighlight);
      projectColumn.append(card);
    });

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('graph-lines');
    svg.setAttribute('aria-hidden', 'true');

    canvas.append(roleColumn, projectColumn, svg);
    root.append(canvas);

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();

    function draw() {
      const canvasRect = canvas.getBoundingClientRect();
      const projectCards = [...projectColumn.querySelectorAll('.project-card')];
      const roleButtons = [...roleColumn.querySelectorAll('.role')];

      canvas.style.height = `${projectColumn.offsetHeight}px`;
      svg.setAttribute('viewBox', `0 0 ${canvas.clientWidth} ${canvas.clientHeight}`);

      const projectCenters = projectCards.map(card => {
        const rect = card.getBoundingClientRect();
        return rect.top - canvasRect.top + rect.height / 2;
      });

      const rolePositions = roles.map(role => {
        const positions = data
          .map((project, index) => project.roles.includes(role) ? projectCenters[index] : null)
          .filter(position => position !== null);
        return positions.length
          ? positions.reduce((sum, position) => sum + position, 0) / positions.length
          : 0;
      });

      const separated = rolePositions.map((position, index) => ({
        position,
        index
      })).sort((a, b) => a.position - b.position);

      for (let index = 1; index < separated.length; index += 1) {
        separated[index].position = Math.max(separated[index].position, separated[index - 1].position + 44);
      }

      separated.forEach(item => {
        roleButtons[item.index].style.top = `${item.position}px`;
      });

      const sourceX = roleColumn.getBoundingClientRect().right - canvasRect.left;
      const paths = [];

      data.forEach((project, projectIndex) => {
        const targetRect = projectCards[projectIndex].getBoundingClientRect();
        project.roles.forEach(role => {
          const roleIndex = roles.indexOf(role);
          const roleRect = roleButtons[roleIndex].getBoundingClientRect();
          const source = [sourceX, roleRect.top - canvasRect.top + roleRect.height / 2];
          const target = [targetRect.left - canvasRect.left, targetRect.top - canvasRect.top + targetRect.height / 2];
          const link = d3.linkHorizontal()
            .source(d => d.source)
            .target(d => d.target)
            .x(d => d[0])
            .y(d => d[1]);
          paths.push({
            role,
            project: project.index,
            d: link({ source, target })
          });
        });
      });

      d3.select(svg)
        .selectAll('path')
        .data(paths)
        .join('path')
        .attr('d', path => path.d)
        .attr('stroke', path => COLORS[path.role])
        .attr('data-role', path => path.role)
        .attr('data-project', path => path.project);
    }

    function highlightRole(role) {
      canvas.classList.add('hl');
      canvas.querySelectorAll('.role').forEach(element => {
        element.classList.toggle('hl', element.dataset.role === role);
        element.classList.toggle('dim', element.dataset.role !== role);
      });
      canvas.querySelectorAll('.project-card').forEach(element => {
        const matches = element.dataset.roles.split(',').includes(role);
        element.classList.toggle('hl', matches);
        element.classList.toggle('dim', !matches);
      });
      canvas.querySelectorAll('.graph-lines path').forEach(element => {
        const matches = element.dataset.role === role;
        element.classList.toggle('hl', matches);
        element.classList.toggle('dim', !matches);
      });
    }

    function highlightProject(project) {
      canvas.classList.add('hl');
      canvas.querySelectorAll('.role').forEach(element => {
        const matches = project.roles.includes(element.dataset.role);
        element.classList.toggle('hl', matches);
        element.classList.toggle('dim', !matches);
      });
      canvas.querySelectorAll('.project-card').forEach(element => {
        const matches = Number(element.dataset.project) === project.index;
        element.classList.toggle('hl', matches);
        element.classList.toggle('dim', !matches);
      });
      canvas.querySelectorAll('.graph-lines path').forEach(element => {
        const matches = Number(element.dataset.project) === project.index;
        element.classList.toggle('hl', matches);
        element.classList.toggle('dim', !matches);
      });
    }

    function clearHighlight() {
      canvas.classList.remove('hl');
      canvas.querySelectorAll('.hl, .dim').forEach(element => {
        element.classList.remove('hl', 'dim');
      });
    }
  }
}

function makePlaceholder(name) {
  const placeholder = document.createElement('span');
  placeholder.className = 'project-placeholder';
  placeholder.textContent = name.trim().charAt(0).toUpperCase() || '?';
  placeholder.setAttribute('aria-hidden', 'true');
  return placeholder;
}
