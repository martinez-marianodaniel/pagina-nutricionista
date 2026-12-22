document.addEventListener("DOMContentLoaded", function () {
    const header = document.querySelector(".site-header");
    const toggle = header.querySelector(".menu-toggle");
    const nav = document.getElementById("menu-principal");
    const compact = window.matchMedia("(max-width: 1024px)");

    function setMenu(open) {
        header.classList.toggle("is-open", open);
        toggle.setAttribute("aria-expanded", String(open));
        toggle.querySelector(".sr-only").textContent = open ? "Cerrar menú" : "Abrir menú";
    }

    header.classList.add("has-menu");
    toggle.addEventListener("click", function () {
        header.classList.add("menu-animado");
        setMenu(!header.classList.contains("is-open"));
    });
    header.addEventListener("click", function (event) {
        if (event.target.closest("a")) {
            setMenu(false);
        }
    });
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && header.classList.contains("is-open")) {
            setMenu(false);
            toggle.focus();
        }
    });
    header.addEventListener("focusout", function (event) {
        if (event.relatedTarget && !header.contains(event.relatedTarget)) {
            setMenu(false);
        }
    });
    compact.addEventListener("change", function () {
        header.classList.remove("menu-animado");
        setMenu(false);
        if (compact.matches && nav.contains(document.activeElement)) {
            toggle.focus();
        } else if (!compact.matches && document.activeElement === toggle) {
            nav.querySelector("a").focus();
        }
    });

    document.addEventListener("pointerdown", function (event) {
        if (!header.contains(event.target) && header.classList.contains("is-open")) setMenu(false);
    });

    // El umbral es el primer tercio de la pantalla. Nunca se fuerza el desplazamiento.
    const links = [...nav.querySelectorAll('a[href^="#"]')];
    if (links.length && "IntersectionObserver" in window) {
        const sections = [...document.querySelectorAll("main > section")];
        const footer = document.querySelector("footer");
        function markCurrent() {
            // En ventanas altas, Pago puede no alcanzar el umbral aunque ya no se pueda bajar.
            const atEnd = footer.getBoundingClientRect().bottom <= innerHeight + 1;
            // En ventanas altas varias anclas pueden compartir el último desplazamiento.
            const anchor = sections.findIndex(section => section.id && "#" + section.id === location.hash);
            const target = sections[anchor];
            const gap = target && target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop);
            const aligned = target && (Math.abs(gap) <= 1 || (atEnd && gap >= -1));
            const index = aligned ? anchor :
                atEnd ? sections.length - 1 : sections.findLastIndex(section =>
                section.getBoundingClientRect().top <= Math.ceil(innerHeight / 3));
            links.forEach((link, i) => {
                if (i === Math.max(0, index)) link.setAttribute("aria-current", "location");
                else link.removeAttribute("aria-current");
            });
        }
        let observer;
        function observeSections() {
            observer?.disconnect();
            observer = new IntersectionObserver(markCurrent, {
                rootMargin: "0px 0px -" + Math.floor(innerHeight * 2 / 3) + "px 0px"
            });
            sections.forEach(section => observer.observe(section));
            markCurrent();
        }
        new IntersectionObserver(markCurrent, { threshold: [0, 1] }).observe(footer);
        window.addEventListener("hashchange", markCurrent);
        window.addEventListener("scrollend", markCurrent);
        window.addEventListener("resize", observeSections);
        observeSections();
    }

    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const pointer = matchMedia("(hover: hover) and (pointer: fine)");
    const grove = document.querySelector(".huerto");
    // Cargar la física solo cuando la portada puede usarla. La lectura no depende del motor.
    let engine;
    async function decorate() {
        if (!grove || reduced.matches || !pointer.matches) return;
        engine ??= import("./motor/motion.js");
        try {
            await engine;
        } catch {
            return; // Composición estática sin el archivo opcional.
        }
        if (reduced.matches || !pointer.matches || !window.Motion || grove.dataset.active) return;
        grove.dataset.active = "true";
        const layers = [...grove.querySelectorAll("[data-plano]")];
        const details = [...grove.querySelectorAll("[data-giro]")];
        const x = Motion.springValue(0, { stiffness: 135, damping: 19 });
        const y = Motion.springValue(0, { stiffness: 135, damping: 19 });
        let progress = 0, frame;
        function paint() {
            frame = null;
            const horizontal = x.get();
            const vertical = y.get() + progress * 1.6;
            for (const layer of layers) {
                const depth = Number(layer.dataset.plano);
                layer.style.transform = `translate(${depth * horizontal}px, ${depth * vertical}px)`;
            }
            for (const detail of details) {
                const angle = Number(detail.dataset.giro) * (horizontal * .65 + vertical * .35);
                detail.style.transform = `rotate(${angle}deg)`;
            }
        }
        function request() { frame ??= requestAnimationFrame(paint); }
        function follow(event) {
            if (!pointer.matches || event.pointerType !== "mouse") return;
            const rect = grove.getBoundingClientRect();
            x.set(2 * (event.clientX - rect.left) / rect.width - 1);
            y.set(2 * (event.clientY - rect.top) / rect.height - 1);
        }
        function rest() { x.set(0); y.set(0); }
        x.on("change", request);
        y.on("change", request);
        const stop = Motion.scroll(value => {
            if (progress === value) return;
            progress = value;
            request();
        }, { target: grove, offset: ["start start", "end start"] });
        grove.addEventListener("pointermove", follow);
        grove.addEventListener("pointerleave", rest);
        function release() {
            pointer.removeEventListener("change", release);
            reduced.removeEventListener("change", release);
            stop();
            x.destroy();
            y.destroy();
            cancelAnimationFrame(frame);
            [...layers, ...details].forEach(layer => layer.style.transform = "");
            grove.removeEventListener("pointermove", follow);
            grove.removeEventListener("pointerleave", rest);
            delete grove.dataset.active;
        }
        pointer.addEventListener("change", release);
        reduced.addEventListener("change", release);
    }
    // La descarga del motor opcional no debe competir con la pintura de portada.
    window.addEventListener("load", decorate, { once: true });
    reduced.addEventListener("change", decorate);
    pointer.addEventListener("change", decorate);

    // Las vías directas funcionan incluso sin script. Conservar el estado al plegar.
    let map = document.querySelector("#mapa iframe");
    const agenda = document.getElementById("agenda");
    if (map && agenda) {
        const widget = agenda.querySelector(".calendly-inline-widget");
        const status = agenda.querySelector('[role="status"]');
        const agendaButton = document.querySelector('[aria-controls="agenda"]');
        let loader, timeout, slow;

        function announce(state, text) {
            clearTimeout(timeout);
            clearTimeout(slow);
            agenda.dataset.state = state;
            widget.inert = state !== "ready";
            status.classList.toggle("sr-only", state === "ready");
            status.textContent = text;
        }

        function failed() {
            if (agenda.dataset.state !== "loading") return;
            if (loader) {
                loader.onload = loader.onerror = null;
                loader.remove();
                loader = null;
            }
            widget.replaceChildren();
            announce("error", "No se pudo cargar la agenda. Podés reintentar o abrirla en Calendly.");
            if (!agenda.hidden) agendaButton.querySelector("span").textContent = "Reintentar";
        }

        function mount() {
            try {
                window.Calendly.initInlineWidget({ url: widget.dataset.url, parentElement: widget });
                widget.querySelector("iframe").title = "Agenda de turnos en Calendly";
            } catch {
                failed();
            }
        }

        // El evento load del iframe también puede ocurrir ante un bloqueo.
        window.addEventListener("message", event => {
            if (agenda.dataset.state !== "loading" || event.origin !== "https://calendly.com" ||
                event.source !== widget.querySelector("iframe")?.contentWindow) return;
            if (["calendly.event_type_viewed", "calendly.profile_page_viewed"].includes(event.data?.event)) {
                announce("ready", "Agenda cargada.");
            }
        });

        function loadAgenda() {
            if (["loading", "ready"].includes(agenda.dataset.state)) return;
            if (widget.dataset.demoSrc) {
                const frame = document.createElement("iframe");
                frame.src = widget.dataset.demoSrc;
                frame.title = "Agenda de demostración";
                widget.replaceChildren(frame);
                announce("ready", "Agenda de demostración cargada.");
                return;
            }
            announce("loading", "Cargando la agenda…");
            slow = setTimeout(() => {
                status.textContent = "La agenda está tardando. También podés abrirla en Calendly.";
            }, 4000);
            timeout = setTimeout(failed, 20000);
            if (window.Calendly?.initInlineWidget) {
                mount();
            } else {
                loader = document.createElement("script");
                loader.src = "https://assets.calendly.com/assets/external/widget.js";
                loader.onload = mount;
                loader.onerror = failed;
                document.head.append(loader);
            }
        }

        // Un marco bloqueado también puede emitir load. Permitir una recarga explícita.
        document.querySelector("#mapa .accion-panel").addEventListener("click", () => {
            // Reemplazar el marco cancela incluso una primera solicitud que sigue pendiente.
            const fresh = map.cloneNode(false);
            map.replaceWith(fresh);
            map = fresh;
        });

        function setPanel(button, panel, open) {
            panel.hidden = !open;
            button.setAttribute("aria-expanded", String(open));
            button.querySelector("span").textContent = (open ? "Ocultar " : "Ver ") + panel.id;
        }

        agenda.querySelector(".accion-panel").addEventListener("click", () => {
            setPanel(agendaButton, agenda, false);
            agendaButton.focus();
        });

        document.querySelectorAll(".desplegar").forEach(button => {
            const panel = document.getElementById(button.getAttribute("aria-controls"));
            button.hidden = false;
            button.addEventListener("click", () => {
                const open = panel.hidden || panel.dataset.state === "error";
                setPanel(button, panel, open);
                if (!open) return;
                if (panel === agenda) loadAgenda();
                else if (!map.hasAttribute("src")) map.src = map.dataset.src;
            });
        });
    }

    const modal = document.getElementById("modal-servicios");
    if (modal && typeof modal.showModal === "function") {
        const title = modal.querySelector("h3");
        const description = modal.querySelector("#modal-servicio-aviso");
        const order = modal.querySelector("#orden");
        const close = modal.querySelector(".modal-close");
        const [previous, next] = modal.querySelectorAll(".recorrido button");
        const triggers = [...document.querySelectorAll(".servicio-trigger")];
        modal.style.setProperty("--cantidad", triggers.length);
        const sample = modal.querySelector(".muestra");
        const pictures = [...sample.children];
        let lastTrigger, current, drag, rebound;

        function display(index) {
            current = (index + triggers.length) % triggers.length;
            title.textContent = triggers[current].querySelector("span").textContent;
            // La misma fuente HTML se lee en la página si no hay diálogo nativo.
            const content = triggers[current].nextElementSibling.cloneNode(true);
            description.replaceChildren(...content.childNodes);
            order.textContent = "Servicio " + (current + 1) + " de " + triggers.length;
            modal.style.setProperty("--avance", current * 100 + "%");
            pictures.forEach((picture, i) => picture.classList.toggle("actual", i === current));
            // Con detalles extensos, volver al comienzo sin dejar el foco fuera de vista.
            if (modal.open) {
                modal.scrollTop = 0;
                close.focus({ preventScroll: true });
            }
        }

        // El gesto solo opera sobre la lámina. La página conserva el desplazamiento vertical.
        function clearDrag() {
            if (drag && sample.hasPointerCapture(drag.id)) sample.releasePointerCapture(drag.id);
            drag = null;
            rebound?.cancel();
            sample.style.transform = "";
        }
        sample.addEventListener("pointerdown", event => {
            if (drag || !event.isPrimary || event.button !== 0) return;
            const x = new DOMMatrixReadOnly(getComputedStyle(sample).transform).m41;
            clearDrag();
            sample.style.transform = "translateX(" + x + "px)";
            drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: x, time: event.timeStamp };
            sample.setPointerCapture(drag.id);
        });
        sample.addEventListener("pointermove", event => {
            if (event.pointerId !== drag?.id || reduced.matches) return;
            const dx = event.clientX - drag.x + drag.start;
            const shift = Math.sign(dx) * (Math.min(Math.abs(dx), 64) + .18 * Math.max(0, Math.abs(dx) - 64));
            sample.style.transform = "translateX(" + shift + "px)";
        });
        sample.addEventListener("pointerup", event => {
            if (event.pointerId !== drag?.id) return;
            const dx = event.clientX - drag.x;
            const horizontal = Math.abs(dx) > Math.abs(event.clientY - drag.y);
            const speed = dx / Math.max(1, event.timeStamp - drag.time);
            const from = sample.style.transform;
            clearDrag();
            if (horizontal && (Math.abs(dx) >= 48 || (Math.abs(dx) > 16 && Math.abs(speed) > .45))) {
                display(current - Math.sign(dx));
            }
            if (!reduced.matches) {
                rebound = sample.animate([{transform: from}, {transform: "translateX(0)"}],
                    {duration: 260, easing: "cubic-bezier(.23,1,.32,1)"});
            }
        });
        function cancelPointer(event) {
            if (event.pointerId === drag?.id) clearDrag();
        }
        sample.addEventListener("lostpointercapture", cancelPointer);
        sample.addEventListener("pointercancel", cancelPointer);
        reduced.addEventListener("change", clearDrag);
        window.addEventListener("resize", clearDrag);

        triggers.forEach(function (trigger, index) {
            trigger.disabled = false;
            trigger.addEventListener("click", function () {
                lastTrigger = trigger;
                display(index);
                modal.showModal();
                document.documentElement.classList.add("modal-open");
            });
        });

        document.querySelector(".servicios-lista").classList.add("con-galeria");

        function closeModal() {
            clearDrag();
            modal.close();
            document.documentElement.classList.remove("modal-open");
            lastTrigger.focus({ preventScroll: true });
        }

        function step(direction) {
            clearDrag();
            display(current + direction);
        }
        previous.addEventListener("click", () => step(-1));
        next.addEventListener("click", () => step(1));
        close.addEventListener("click", closeModal);
        modal.addEventListener("click", function (event) {
            if (event.target === modal) closeModal();
        });
        modal.addEventListener("keydown", function (event) {
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                step(event.key === "ArrowRight" ? 1 : -1);
            }
            if (event.key === "Tab") {
                event.preventDefault();
                const controls = [...modal.querySelectorAll("button, summary")];
                const index = controls.indexOf(document.activeElement);
                controls[(index + (event.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
            }
        });
        modal.addEventListener("cancel", function (event) {
            event.preventDefault();
            closeModal();
        });
    }

    document.querySelectorAll(".btn-copy").forEach(function (button) {
        const status = button.nextElementSibling;
        const field = button.closest(".dato-pago").querySelector("span").textContent;
        const entity = button.closest(".pago-card").querySelector("h3").textContent;
        const label = field + " de " + entity;
        let timer;
        let attempt = 0;

        function show(message) {
            button.dataset.state = message === "Copiado" ? "ok" : message === "Copiar" ? "idle" : "error";
            const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            const use = document.createElementNS(icon.namespaceURI, "use");
            icon.setAttribute("class", "icon");
            icon.setAttribute("aria-hidden", "true");
            use.setAttribute("href", "Imagenes/iconos.svg#" + (message === "Copiado" ? "Check" : "Copy"));
            icon.append(use);
            button.replaceChildren(icon, message);
            button.setAttribute("aria-label", message + " · " + label);
        }

        show("Copiar");
        button.hidden = false;
        button.addEventListener("click", async function () {
            const current = ++attempt;
            clearTimeout(timer);
            status.textContent = "";
            show("Copiar");
            let result;
            try {
                await navigator.clipboard.writeText(button.dataset.copy);
                result = "Copiado";
            } catch {
                result = "No se pudo copiar";
            }
            // Una promesa anterior puede terminar después del último intento.
            if (current !== attempt) return;
            show(result);
            status.textContent = label + ". " + result;
            timer = setTimeout(function () {
                show("Copiar");
                status.textContent = "";
            }, 1600);
        });
    });
});
