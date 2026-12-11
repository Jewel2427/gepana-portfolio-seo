document.addEventListener("DOMContentLoaded", () => {
  document.documentElement.classList.add("js-ready");

  // Portfolio category filter. "All work" shows every category card; any other
  // chip shows just that category. The URL hash keeps the choice, so a link like
  // portfolio.html#food opens straight onto that category.
  const pfFilters = Array.from(document.querySelectorAll(".pf-filter"));
  const pfGroups = Array.from(document.querySelectorAll(".pf-group"));
  const pfEmpty = document.getElementById("pfEmpty");

  if (pfFilters.length && pfGroups.length) {
    const applyFilter = (category, updateHash) => {
      const known = pfFilters.some((chip) => chip.dataset.filter === category);
      const choice = known ? category : "all";
      let shown = 0;

      pfFilters.forEach((chip) => {
        const on = chip.dataset.filter === choice;
        chip.classList.toggle("is-active", on);
        chip.setAttribute("aria-pressed", String(on));
      });

      pfGroups.forEach((group) => {
        const visible = choice === "all" || group.dataset.category === choice;
        group.hidden = !visible;
        if (visible) shown += 1;
      });

      if (pfEmpty) pfEmpty.hidden = shown > 0;

      if (updateHash) {
        const url = choice === "all" ? location.pathname + location.search : `#${choice}`;
        history.replaceState(null, "", url);
      }
    };

    pfFilters.forEach((chip) => {
      chip.addEventListener("click", () => applyFilter(chip.dataset.filter, true));
    });

    applyFilter(location.hash.replace("#", "") || "all", false);
  }


  // Working hours: 10:00 PM to 6:00 AM Philippine time (UTC+8, no daylight saving), Monday to Friday.
  // Home and Contact show a live "Working now / Offline" status line.
  const statusText = document.getElementById("hoursStatusText");

  if (statusText) {
    const PHT_OFFSET = 8 * 60 * 60 * 1000;
    const HOUR = 60 * 60 * 1000;
    const SHIFT_START = 22;
    const SHIFT_HOURS = 8;
    const WORK_DAYS = [1, 2, 3, 4, 5];

    const statusBox = document.getElementById("hoursStatus");

    // Midnight (as a real moment in time) of the Philippine calendar day `daysAhead` from now
    const phMidnight = (now, daysAhead) => {
      const ph = new Date(now + PHT_OFFSET);
      return Date.UTC(ph.getUTCFullYear(), ph.getUTCMonth(), ph.getUTCDate() + daysAhead) - PHT_OFFSET;
    };

    // The shift that is running now, or the next one to start
    const currentOrNextShift = (now) => {
      for (let daysAhead = -1; daysAhead <= 7; daysAhead += 1) {
        const start = phMidnight(now, daysAhead) + SHIFT_START * HOUR;
        const end = start + SHIFT_HOURS * HOUR;
        const phDay = new Date(start + PHT_OFFSET).getUTCDay();

        if (WORK_DAYS.includes(phDay) && end > now) {
          return { start, end, online: start <= now };
        }
      }
      return null;
    };

    const phTime = (date) =>
      new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" }).format(date);

    const countdown = (ms) => {
      const totalMinutes = Math.max(1, Math.round(ms / 60000));
      const days = Math.floor(totalMinutes / 1440);
      const hours = Math.floor((totalMinutes % 1440) / 60);
      const minutes = totalMinutes % 60;
      if (days) return `${days}d ${hours}h`;
      return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
    };

    const render = () => {
      const now = Date.now();
      const shift = currentOrNextShift(now);
      if (!shift) return;
      statusBox.classList.toggle("is-online", shift.online);
      statusText.textContent = shift.online
        ? `Working now, until ${phTime(shift.end)}`
        : `Offline, back in ${countdown(shift.start - now)}`;
    };

    render();
    setInterval(render, 1000);
  }

  const lightbox = document.getElementById("lightbox");

  if (lightbox && typeof lightbox.showModal === "function") {
    const lightboxImage = lightbox.querySelector("img");

    document.querySelectorAll(".graphic-preview").forEach((preview) => {
      preview.addEventListener("click", () => {
        const thumbnail = preview.querySelector("img");
        lightboxImage.src = preview.dataset.full;
        lightboxImage.alt = thumbnail ? thumbnail.alt : "";
        lightbox.showModal();
      });
    });

    lightbox.querySelector(".lightbox-close").addEventListener("click", () => lightbox.close());

    // Clicking the dark backdrop (outside the image) closes it too
    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) {
        lightbox.close();
      }
    });
  }

  const revealSections = document.querySelectorAll(".reveal");

  if ("IntersectionObserver" in window) {
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15 });

    revealSections.forEach((section) => revealObserver.observe(section));
  } else {
    revealSections.forEach((section) => section.classList.add("is-visible"));
  }

  // Curved dock: the bar is a frosted pane clipped to a generated path, so the
  // notch is cut out of the glass itself rather than drawn as an outline. The
  // notch and the bubble rest on the current page and slide across to whatever
  // is hovered or focused.
  const dock = document.querySelector(".dock");

  if (dock) {
    const glass = dock.querySelector(".dock-glass");
    const bubble = dock.querySelector(".dock-bubble");
    const dockItems = Array.from(dock.querySelectorAll(".dock-item"));
    const currentItem = dock.querySelector(".dock-item.active") || dockItems[0];
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const NOTCH = 38;   // half-width of the dip
    const DEPTH = 31;   // how far the dip cuts down from the top edge
    const RADIUS = 24;  // corner rounding of the bar
    const BUBBLE = 54;
    const BUBBLE_Y = -23;

    let dockWidth = 0;
    let dockHeight = 0;
    let target = 0;
    let position = 0;
    let frame = null;

    const centerOf = (item) => {
      const itemBox = item.getBoundingClientRect();
      const dockBox = dock.getBoundingClientRect();
      return itemBox.left - dockBox.left + itemBox.width / 2;
    };

    // Near either end of a narrow dock the full-width notch would run into the
    // rounded corner, so the notch narrows there instead of stopping short.
    // The bubble uses the same centre, so the two always line up.
    const MIN_NOTCH = 26;

    const notchAt = (raw) => {
      const cx = Math.max(RADIUS + MIN_NOTCH, Math.min(raw, dockWidth - RADIUS - MIN_NOTCH));
      const half = Math.min(NOTCH, cx - RADIUS, dockWidth - RADIUS - cx);
      return { cx, half };
    };

    const pathFor = (cx, half) => {
      return [
        `M ${RADIUS} 0`,
        `H ${cx - half}`,
        `C ${cx - half * 0.46} 0 ${cx - half * 0.64} ${DEPTH} ${cx} ${DEPTH}`,
        `C ${cx + half * 0.64} ${DEPTH} ${cx + half * 0.46} 0 ${cx + half} 0`,
        `H ${dockWidth - RADIUS}`,
        `A ${RADIUS} ${RADIUS} 0 0 1 ${dockWidth} ${RADIUS}`,
        `V ${dockHeight - RADIUS}`,
        `A ${RADIUS} ${RADIUS} 0 0 1 ${dockWidth - RADIUS} ${dockHeight}`,
        `H ${RADIUS}`,
        `A ${RADIUS} ${RADIUS} 0 0 1 0 ${dockHeight - RADIUS}`,
        `V ${RADIUS}`,
        `A ${RADIUS} ${RADIUS} 0 0 1 ${RADIUS} 0`,
        "Z"
      ].join(" ");
    };

    const paint = (raw) => {
      const { cx, half } = notchAt(raw);
      const clip = `path("${pathFor(cx, half)}")`;
      glass.style.clipPath = clip;
      glass.style.webkitClipPath = clip;
      bubble.style.transform = `translate(${cx - BUBBLE / 2}px, ${BUBBLE_Y}px)`;

      const nearest = dockItems.reduce(
        (best, item) => (Math.abs(centerOf(item) - cx) < Math.abs(centerOf(best) - cx) ? item : best),
        dockItems[0]
      );
      dockItems.forEach((item) => item.classList.toggle("dipped", item === nearest));
    };

    const step = () => {
      position += (target - position) * 0.22;

      if (Math.abs(target - position) < 0.5) {
        position = target;
        frame = null;
      } else {
        frame = requestAnimationFrame(step);
      }

      paint(position);
    };

    const slideTo = (cx) => {
      target = cx;

      if (reduceMotion) {
        position = cx;
        paint(position);
        return;
      }

      if (!frame) {
        frame = requestAnimationFrame(step);
      }
    };

    const measure = () => {
      const dockBox = dock.getBoundingClientRect();
      dockWidth = dockBox.width;
      dockHeight = dockBox.height;

      if (frame) {
        cancelAnimationFrame(frame);
        frame = null;
      }

      position = centerOf(currentItem);
      target = position;
      paint(position);
    };

    dockItems.forEach((item) => {
      item.addEventListener("mouseenter", () => slideTo(centerOf(item)));
      item.addEventListener("focus", () => slideTo(centerOf(item)));
    });

    dock.addEventListener("mouseleave", () => slideTo(centerOf(currentItem)));
    dock.addEventListener("focusout", () => slideTo(centerOf(currentItem)));

    measure();
    window.addEventListener("resize", measure);
  }

  // Travel coverflow on the about page. The active card faces front, its two
  // neighbours sit behind it turned, and it advances on its own until the
  // visitor hovers, focuses or interacts with it.
  const carousel = document.getElementById("travelCarousel");

  if (carousel) {
    const slides = Array.from(carousel.querySelectorAll(".travel-slide"));
    const dotsBox = carousel.querySelector(".travel-dots");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const AUTOPLAY_MS = 4500;

    let slideIndex = 0;
    let timer = null;

    const place = () => {
      const total = slides.length;

      slides.forEach((slide, i) => {
        const offset = (i - slideIndex + total) % total;
        slide.classList.remove("is-active", "is-next", "is-prev");

        if (offset === 0) {
          slide.classList.add("is-active");
        } else if (offset === 1) {
          slide.classList.add("is-next");
        } else if (offset === total - 1) {
          slide.classList.add("is-prev");
        }

        slide.setAttribute("aria-hidden", offset === 0 ? "false" : "true");
      });

      dotsBox.querySelectorAll("button").forEach((dot, i) => {
        dot.classList.toggle("active", i === slideIndex);
        dot.setAttribute("aria-current", i === slideIndex ? "true" : "false");
      });
    };

    const showSlide = (next) => {
      slideIndex = (next + slides.length) % slides.length;
      place();
    };

    const stopAuto = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const startAuto = () => {
      if (reduceMotion || slides.length < 2) return;
      stopAuto();
      timer = setInterval(() => showSlide(slideIndex + 1), AUTOPLAY_MS);
    };

    // Any manual move restarts the countdown, so the carousel does not jump
    // away the moment someone clicks
    const goTo = (next) => {
      showSlide(next);
      startAuto();
    };

    slides.forEach((slide, i) => {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.setAttribute("aria-label", `Photo ${i + 1} of ${slides.length}`);
      dot.addEventListener("click", () => goTo(i));
      dotsBox.appendChild(dot);

      // Clicking a card that is peeking from the side brings it to the front
      slide.addEventListener("click", () => {
        if (slide.classList.contains("is-next")) goTo(slideIndex + 1);
        if (slide.classList.contains("is-prev")) goTo(slideIndex - 1);
      });
    });

    carousel.querySelector(".travel-prev").addEventListener("click", () => goTo(slideIndex - 1));
    carousel.querySelector(".travel-next").addEventListener("click", () => goTo(slideIndex + 1));

    carousel.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") goTo(slideIndex - 1);
      if (event.key === "ArrowRight") goTo(slideIndex + 1);
    });

    carousel.addEventListener("mouseenter", stopAuto);
    carousel.addEventListener("mouseleave", startAuto);
    carousel.addEventListener("focusin", stopAuto);
    carousel.addEventListener("focusout", startAuto);

    // Don't keep cycling in a tab nobody is looking at
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stopAuto();
      else startAuto();
    });

    showSlide(0);
    startAuto();
  }

  // Contact Details: live clocks for the places clients usually write from.
  const cdZones = document.getElementById("cdZones");

  if (cdZones) {
    const ZONES = [
      { zone: "Asia/Manila", place: "Philippines", abbr: "PHT", home: true },
      { zone: "America/New_York", place: "US Eastern" },
      { zone: "America/Chicago", place: "US Central" },
      { zone: "America/Los_Angeles", place: "US Pacific" },
      { zone: "Australia/Sydney", place: "Australia", locale: "en-AU" }
    ];

    const zoneTiles = ZONES.map((entry) => {
      const tile = document.createElement("div");
      tile.className = entry.home ? "cd-zone is-home" : "cd-zone";
      tile.innerHTML = '<span class="cd-zone-abbr"></span><strong class="cd-zone-time"></strong><small class="cd-zone-meta"></small>';
      cdZones.appendChild(tile);
      return { entry, tile };
    });

    const tickZones = () => {
      const now = new Date();

      zoneTiles.forEach(({ entry, tile }) => {
        // Abbreviations come from the browser so EDT/EST and AEST/AEDT follow daylight saving
        const abbr = entry.abbr || new Intl.DateTimeFormat(entry.locale || "en-US", {
          timeZone: entry.zone, timeZoneName: "short"
        }).formatToParts(now).find((part) => part.type === "timeZoneName").value;

        const time = new Intl.DateTimeFormat("en-US", {
          timeZone: entry.zone, hour: "numeric", minute: "2-digit"
        }).format(now);

        const day = new Intl.DateTimeFormat("en-US", { timeZone: entry.zone, weekday: "short" }).format(now);

        tile.querySelector(".cd-zone-abbr").textContent = abbr;
        tile.querySelector(".cd-zone-time").textContent = time;
        tile.querySelector(".cd-zone-meta").textContent = `${day} · ${entry.place}`;
      });
    };

    tickZones();
    setInterval(tickZones, 20000);
  }

  // Copy buttons next to the email and WhatsApp number
  document.querySelectorAll(".cd-copy").forEach((button) => {
    const label = button.getAttribute("aria-label");

    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(button.dataset.copy);
        button.classList.add("is-copied");
        button.setAttribute("aria-label", "Copied");
        setTimeout(() => {
          button.classList.remove("is-copied");
          button.setAttribute("aria-label", label);
        }, 1600);
      } catch (error) {
        // The clipboard can be blocked (a file:// page, for one); the text stays selectable
      }
    });
  });

  // Walkthrough clips in Recent Work. Nothing is fetched until a card scrolls
  // into view -- the poster still carries the card until then -- and each clip
  // pauses again as soon as it leaves, so only what is on screen is playing.
  const workMedia = Array.from(document.querySelectorAll(".bento-work-media"));

  if (workMedia.length && "IntersectionObserver" in window) {
    const stillMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const mediaObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const video = entry.target;

        if (!entry.isIntersecting) {
          if (!video.paused) video.pause();
          return;
        }

        if (stillMotion) return;

        if (!video.src && video.dataset.src) {
          video.src = video.dataset.src;
        }

        const attempt = video.play();
        if (attempt && typeof attempt.catch === "function") {
          // Autoplay can still be refused; the poster stays put if so
          attempt.catch(() => {});
        }
      });
    }, { threshold: 0.35 });

    workMedia.forEach((video) => mediaObserver.observe(video));

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) workMedia.forEach((video) => video.pause());
    });
  }
  // Gmail-style compose card on the Contact page. "To" is fixed to Jewel, so the
  // visitor only writes a subject and message. Each button hands the message to
  // a real sender: a Gmail draft, a WhatsApp chat, or their own email app.
  const composeForm = document.getElementById("composeForm");

  if (composeForm) {
    const subjectField = document.getElementById("composeSubject");
    const messageField = document.getElementById("composeMessage");
    const composeError = document.getElementById("composeError");
    const TO_EMAIL = "jewel.gepana@gmail.com";
    const TO_WHATSAPP = "639760418879";

    const sendMessage = (channel) => {
      const message = messageField.value.trim();
      const subject = subjectField.value.trim() || "Project inquiry";

      if (!message) {
        composeError.textContent = "Write a short message first.";
        composeError.hidden = false;
        messageField.setAttribute("aria-invalid", "true");
        messageField.focus();
        return;
      }

      const s = encodeURIComponent(subject);
      const m = encodeURIComponent(message);

      if (channel === "mail") {
        window.location.href = `mailto:${TO_EMAIL}?subject=${s}&body=${m}`;
        return;
      }

      const url = channel === "whatsapp"
        ? `https://wa.me/${TO_WHATSAPP}?text=${encodeURIComponent(`${subject}\n\n${message}`)}`
        : `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(TO_EMAIL)}&su=${s}&body=${m}`;

      window.open(url, "_blank", "noopener");
    };

    composeForm.addEventListener("input", (event) => {
      event.target.removeAttribute("aria-invalid");
      composeError.hidden = true;
    });

    // Enter in the subject line sends with Gmail, the main option
    composeForm.addEventListener("submit", (event) => {
      event.preventDefault();
      sendMessage("gmail");
    });

    composeForm.querySelectorAll("[data-send]").forEach((button) => {
      button.addEventListener("click", () => sendMessage(button.dataset.send));
    });
  }
});

// Light / dark switch (the choice is remembered on this device; the site opens dark by default)
(() => {
  const root = document.documentElement;
  const toggles = document.querySelectorAll(".theme-toggle");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (!toggles.length) return;

  const applyTheme = (light) => {
    if (light) root.setAttribute("data-theme", "light");
    else root.removeAttribute("data-theme");
    if (themeMeta) themeMeta.setAttribute("content", light ? "#F5F8FF" : "#050B1E");
    toggles.forEach((t) => t.setAttribute("aria-label", light ? "Switch to dark version" : "Switch to light version"));
  };

  applyTheme(root.getAttribute("data-theme") === "light");
  toggles.forEach((t) => t.addEventListener("click", () => {
    const light = root.getAttribute("data-theme") !== "light";
    applyTheme(light);
    try { localStorage.setItem("theme", light ? "light" : "dark"); } catch (e) {}
  }));
})();

// Sidebar opens as a drawer on phones and tablets
(() => {
  const menuBtn = document.querySelector(".menu-btn");
  const scrim = document.querySelector(".side-scrim");
  if (!menuBtn) return;
  const setMenu = (open) => {
    document.body.classList.toggle("side-open", open);
    menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  menuBtn.addEventListener("click", () => setMenu(!document.body.classList.contains("side-open")));
  if (scrim) scrim.addEventListener("click", () => setMenu(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });
})();

// Retractable sidebar on laptops and desktops (choice is remembered on this device)
(() => {
  const root = document.documentElement;
  const btn = document.querySelector(".collapse-btn");
  if (!btn) return;
  document.querySelectorAll(".side-links a").forEach((a) => a.setAttribute("title", a.textContent.trim()));
  const sync = () => {
    const collapsed = root.classList.contains("side-collapsed");
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    btn.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
    btn.setAttribute("title", collapsed ? "Expand sidebar" : "Collapse sidebar");
  };
  sync();
  btn.addEventListener("click", () => {
    const collapsed = root.classList.toggle("side-collapsed");
    try { localStorage.setItem("sidebar", collapsed ? "collapsed" : "open"); } catch (e) {}
    sync();
  });
})();
