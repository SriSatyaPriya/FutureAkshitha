import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search, Clock3, BookOpen, X, CheckCircle2, ArrowRight,
  GraduationCap, BriefcaseBusiness, Sparkles, Award, Filter,
  Globe, FileText, Rocket, Monitor, Zap, Loader2,
} from "lucide-react";
import { getCurrentUser } from "../services/demoStore";
import { apiRequest } from "../services/api";

const SECTIONS = [
  { key: "english", label: "English Courses", annexure: "Annexure A", category: "English Courses", icon: BookOpen, color: "text-blue-600" },
  { key: "hindi", label: "Hindi Courses", annexure: "Annexure B", category: "Hindi Courses", icon: Globe, color: "text-purple-600" },
  { key: "fsa", label: "Future Skill Academy", annexure: "Annexure C", category: "Future Skill Academy", icon: Rocket, color: "text-green-600" },
  { key: "avga", label: "AVGC Courses", annexure: "Annexure C", category: "AVGC Courses", icon: Monitor, color: "text-orange-600" },
  { key: "internships", label: "Internships", annexure: "Annexure D", category: "Internships", icon: BriefcaseBusiness, color: "text-indigo-600" },
  { key: "projects", label: "Student Projects", annexure: "Annexure D", category: "Student Projects", icon: FileText, color: "text-pink-600" },
];

function formatDuration(item) {
  if (item.duration_hours) return `${item.duration_hours} hours`;
  if (item.duration_weeks) return `${item.duration_weeks} weeks`;
  if (item.duration) return item.duration;
  return null;
}

function formatMeta(item) {
  const parts = [];
  if (item.vertical) parts.push(item.vertical);
  if (item.delivery_mode) parts.push(item.delivery_mode);
  return parts;
}

// In-memory catalogue cache keyed by the full request URL.
// TTL is 5 minutes; stale entries are ignored on read.
const CATALOGUE_CACHE = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

function getCachedCatalogue(url) {
  const entry = CATALOGUE_CACHE.get(url);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    CATALOGUE_CACHE.delete(url);
    return null;
  }
  return entry.data;
}

function setCachedCatalogue(url, data) {
  CATALOGUE_CACHE.set(url, { data, timestamp: Date.now() });
}

export default function Courses() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [itemType, setItemType] = useState("");
  const [annexure, setAnnexure] = useState("");
  const [category, setCategory] = useState("");
  const [language, setLanguage] = useState("");
  const [vertical, setVertical] = useState("");
  const [credits, setCredits] = useState("");
  const [minHours, setMinHours] = useState("");
  const [maxHours, setMaxHours] = useState("");
  const [minWeeks, setMinWeeks] = useState("");
  const [maxWeeks, setMaxWeeks] = useState("");
  const [page, setPage] = useState(1);
  const [limit] = useState(50);

  const [currentUser, setCurrentUser] = useState(null);
  const [enrollments, setEnrollments] = useState([]);
  const [notice, setNotice] = useState("");
  const [courses, setCourses] = useState([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [autoEnrollItem, setAutoEnrollItem] = useState(null);
  const [enrollPendingItem, setEnrollPendingItem] = useState(null);
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [enrollmentReceipt, setEnrollmentReceipt] = useState(null);
  const [catalogueApplications, setCatalogueApplications] = useState([]);
  const [applicationPendingItem, setApplicationPendingItem] = useState(null);
  const [isApplying, setIsApplying] = useState(false);
  const [applicationReceipt, setApplicationReceipt] = useState(null);
  const loadCoursesRef = useRef(null);

  const FILTER_ITEM_TYPES = ["All Types", "Course", "Internship", "Project"];
  const LANGUAGES = ["All Languages", "English", "Hindi"];

  useEffect(() => {
    const abortController = new AbortController();
    let cancelled = false;

    async function loadCourses() {
      try {
        setIsLoading(true);
        setLoadError("");

        const params = new URLSearchParams();
        if (search) params.set("search", search);
        if (itemType) params.set("item_type", itemType.toLowerCase());
        if (annexure) params.set("source_annexure", annexure);
        if (category) params.set("source_category", category);
        if (language) params.set("language", language);
        if (vertical) params.set("vertical", vertical);
        if (credits) params.set("credits", credits);
        if (minHours) params.set("min_hours", minHours);
        if (maxHours) params.set("max_hours", maxHours);
        if (minWeeks) params.set("min_weeks", minWeeks);
        if (maxWeeks) params.set("max_weeks", maxWeeks);
        params.set("page", String(page));
        params.set("limit", String(limit));

        const url = `/api/courses?${params.toString()}`;

        // Serve from cache if available (avoid repeated network requests).
        const cached = getCachedCatalogue(url);
        if (cached) {
          if (!cancelled) {
            setCourses(cached.courses);
            setTotal(cached.total);
            setIsLoading(false);
          }
          return;
        }

        const response = await apiRequest(url, { signal: abortController.signal });
        const rows = Array.isArray(response) ? response : (response.courses || []);
        const totalCount = (response && response.pagination && response.pagination.total) || rows.length;

        // Cache successful responses for repeat filter navigation.
        setCachedCatalogue(url, { courses: rows, total: totalCount });

        if (!cancelled) {
          setCourses(rows);
          setTotal(totalCount);
        }
      } catch (err) {
        if (err.name === "AbortError") {
          return;
        }
        if (!cancelled) {
          setLoadError(err.message || "Unable to load catalogue.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    const user = getCurrentUser();
    setCurrentUser(user);

    if (user?.role?.toLowerCase() === "student") {
      apiRequest("/api/enrollments/my")
        .then((response) => {
          const rows = Array.isArray(response) ? response : (response.enrollments || []);
          if (!cancelled) {
            setEnrollments(
              rows.map((item) => ({
                id: item.id,
                studentId: item.student_id ?? item.studentId ?? user.id,
                courseId: item.course_id ?? item.courseId,
                courseTitle: item.title ?? item.course_title ?? item.courseTitle ?? "",
                status: item.status,
              }))
            );
          }
        })
        .catch((err) => {
          console.error("Unable to load enrollments:", err);
        });

      apiRequest("/api/catalogue-applications/my")
        .then((response) => {
          const rows = Array.isArray(response) ? response : (response.applications || []);
          if (!cancelled) {
            setCatalogueApplications(
              rows.map((item) => ({
                id: item.id,
                studentId: item.student_id ?? item.studentId ?? user.id,
                courseId: item.course_id ?? item.courseId,
                itemType: item.item_type,
                status: item.status,
                appliedAt: item.applied_at,
              }))
            );
          }
        })
        .catch((err) => {
          console.error("Unable to load catalogue applications:", err);
        });
    }

    loadCourses();
    loadCoursesRef.current = loadCourses;

    return () => {
      cancelled = true;
      abortController.abort();
    };
}, [search, itemType, annexure, category, language, vertical, credits, minHours, maxHours, minWeeks, maxWeeks, page, limit]);

  const myEnrollments = useMemo(() => {
    if (!currentUser?.id) return [];
    return enrollments.filter(
      (item) => String(item.studentId) === String(currentUser.id)
    );
  }, [enrollments, currentUser]);

  const isEnrolled = (courseId) =>
    myEnrollments.some((item) => String(item.courseId) === String(courseId));

  const isApplied = (courseId) =>
    catalogueApplications.some((item) => String(item.courseId) === String(courseId));

  const getApplicationStatus = (courseId) => {
    const app = catalogueApplications.find((item) => String(item.courseId) === String(courseId));
    return app ? app.status : null;
  };

  // Auto-open enrollment confirmation when returning from login with ?enroll=<courseId>.
  useEffect(() => {
    if (!currentUser?.id || !courses.length) return;

    const params = new URLSearchParams(window.location.search);
    const enrollId = params.get("enroll");
    if (!enrollId) return;

    const course = courses.find((c) => String(c.id) === String(enrollId));
    if (course) {
      const already = myEnrollments.some(
        (item) => String(item.courseId) === String(course.id)
      );
      if (!already) {
        setAutoEnrollItem(course);
      }
      // Clean the URL param so a refresh doesn't re-trigger.
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [currentUser, courses, myEnrollments]);

  // Auto-open application confirmation when returning from login with ?apply=<courseId>.
  useEffect(() => {
    if (!currentUser?.id || !courses.length) return;

    const params = new URLSearchParams(window.location.search);
    const applyId = params.get("apply");
    if (!applyId) return;

    const course = courses.find((c) => String(c.id) === String(applyId));
    if (course) {
      const already = catalogueApplications.some(
        (item) => String(item.courseId) === String(course.id)
      );
      if (!already) {
        setApplicationPendingItem(course);
      }
      // Clean the URL param so a refresh doesn't re-trigger.
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [currentUser, courses, catalogueApplications]);

  const sectionsWithCounts = useMemo(() => {
    return SECTIONS.map((section) => {
      const count = courses.filter((c) => {
        const matchAnnexure = c.source_annexure === section.annexure;
        const matchCategory = c.source_category === section.category;
        return matchAnnexure && matchCategory;
      }).length;
      return { ...section, count };
    });
  }, [courses]);

  const availableVerticals = useMemo(() => {
    const set = new Set();
    courses.forEach((c) => { if (c.vertical) set.add(c.vertical); });
    return Array.from(set).sort();
  }, [courses]);

  const availableCredits = useMemo(() => {
    const set = new Set();
    courses.forEach((c) => { if (c.credits) set.add(c.credits); });
    return Array.from(set).sort((a, b) => a - b);
  }, [courses]);

  async function handleEnroll(item) {
    const user = getCurrentUser();
    if (!user) {
      sessionStorage.setItem("future-akshitha:pending-enroll-course", String(item.id));
      navigate("/login");
      return;
    }
    if (String(user.role || "").toLowerCase() !== "student") {
      setNotice("Only student accounts can enroll in courses.");
      return;
    }
    if (!Number.isInteger(Number(item.id))) {
      setNotice("This item has an invalid database ID.");
      return;
    }
    setEnrollPendingItem(item);
  }

  async function confirmEnroll(item) {
    const user = getCurrentUser();
    setIsEnrolling(true);
    setNotice("");
    try {
      await apiRequest("/api/enrollments", {
        method: "POST",
        body: JSON.stringify({ course_id: Number(item.id) }),
      });
      const response = await apiRequest("/api/enrollments/my");
      const rows = Array.isArray(response) ? response : (response.enrollments || []);
      setEnrollments(
        rows.map((item) => ({
          id: item.id,
          studentId: item.student_id ?? item.studentId ?? user.id,
          courseId: item.course_id ?? item.courseId,
          courseTitle: item.title ?? item.course_title ?? item.courseTitle ?? "",
          status: item.status,
        }))
      );
      const enrollmentId = rows.find(
        (r) => String(r.course_id ?? r.courseId) === String(item.id)
      );
      setEnrollmentReceipt({
        id: enrollmentId ? (enrollmentId.id || enrollmentId.enrollment_id || "ENR-" + Date.now()) : "ENR-" + Date.now(),
        courseId: item.id,
        courseTitle: item.title,
        courseLanguage: item.language || "Not specified",
        studentName: user?.fullName || user?.full_name || "Not provided",
        studentEmail: user?.email || "Not provided",
        duration: formatDuration(item) || "Not specified",
        credits: item.credits || 0,
        enrolledAt: new Date().toISOString(),
      });
      setEnrollPendingItem(null);
      setIsEnrolling(false);
    } catch (err) {
      const errMsg = String(err.message || "");
      if (errMsg.toLowerCase().includes("already enrolled")) {
        setNotice(`You are already enrolled in ${item.title}.`);
      } else if (errMsg.toLowerCase().includes("token") || errMsg.toLowerCase().includes("log in")) {
        setNotice("Your session has expired. Please sign in again.");
        setTimeout(() => navigate("/login"), 1200);
      } else {
        setNotice(errMsg || "Unable to enroll. Please try again.");
      }
      setEnrollPendingItem(null);
      setIsEnrolling(false);
    }
  }

  async function handleApply(item) {
    const user = getCurrentUser();
    if (!user) {
      sessionStorage.setItem("future-akshitha:pending-apply-course", String(item.id));
      sessionStorage.setItem("future-akshitha:pending-apply-type", String(item.item_type));
      navigate("/login");
      return;
    }
    if (String(user.role || "").toLowerCase() !== "student") {
      setNotice("Only student accounts can apply for internships or projects.");
      return;
    }
    if (!Number.isInteger(Number(item.id))) {
      setNotice("This item has an invalid database ID.");
      return;
    }
    setApplicationPendingItem(item);
  }

  async function confirmApply(item) {
    const user = getCurrentUser();
    setIsApplying(true);
    setNotice("");
    try {
      await apiRequest("/api/catalogue-applications", {
        method: "POST",
        body: JSON.stringify({
          course_id: Number(item.id),
          item_type: item.item_type,
        }),
      });
      const response = await apiRequest("/api/catalogue-applications/my");
      const rows = Array.isArray(response) ? response : (response.applications || []);
      setCatalogueApplications(
        rows.map((item) => ({
          id: item.id,
          studentId: item.student_id ?? item.studentId ?? user.id,
          courseId: item.course_id ?? item.courseId,
          itemType: item.item_type,
          status: item.status,
          appliedAt: item.applied_at,
        }))
      );
      const appId = rows.find(
        (r) => String(r.course_id ?? r.courseId) === String(item.id)
      );
      setApplicationReceipt({
        id: appId ? (appId.id || appId.enrollment_id || "APP-" + Date.now()) : "APP-" + Date.now(),
        courseId: item.id,
        courseTitle: item.title,
        itemType: item.item_type,
        studentName: user?.fullName || user?.full_name || "Not provided",
        studentEmail: user?.email || "Not provided",
        status: "pending",
        appliedAt: new Date().toISOString(),
      });
      setApplicationPendingItem(null);
      setIsApplying(false);
    } catch (err) {
      const errMsg = String(err.message || "");
      if (errMsg.toLowerCase().includes("already applied")) {
        setNotice(`You have already applied for ${item.title}.`);
      } else if (errMsg.toLowerCase().includes("token") || errMsg.toLowerCase().includes("log in")) {
        setNotice("Your session has expired. Please sign in again.");
        setTimeout(() => navigate("/login"), 1200);
      } else {
        setNotice(errMsg || "Unable to apply. Please try again.");
      }
      setApplicationPendingItem(null);
      setIsApplying(false);
    }
  }

  function handleClearFilters() {
    setSearch("");
    setItemType("");
    setAnnexure("");
    setCategory("");
    setLanguage("");
    setVertical("");
    setCredits("");
    setMinHours("");
    setMaxHours("");
    setMinWeeks("");
    setMaxWeeks("");
    setPage(1);
  }

  return (
    <main className="courses-page">
      <section className="courses-hero">
        <div className="courses-hero-glow" aria-hidden="true" />
        <div className="courses-hero-content">
          <span className="courses-eyebrow">
            <Sparkles size={15} /> LEARN • BUILD • GROW
          </span>
          <h1>
            Explore <span>Our Catalogue</span>
          </h1>
          <p>
            Browse courses, internships, and student projects from our
            official annexure catalogue. All records are admin-controlled
            and published for public discovery.
          </p>
          <div className="courses-hero-stats">
            <div>
              <strong>{total}+</strong>
              <span>Catalogue records</span>
            </div>
            <div>
              <strong>6 Sections</strong>
              <span>English • Hindi • FSA • AVGC • Internships • Projects</span>
            </div>
            <div>
              <strong>Admin Verified</strong>
              <span>Published and quality-checked</span>
            </div>
          </div>
        </div>
      </section>

      <section className="courses-main">
        <div className="courses-section-heading">
          <div>
            <span className="courses-kicker">OFFICIAL CATALOGUE</span>
            <h2>Discover Learning Opportunities</h2>
            <p>
              Search, filter, and explore every published course,
              internship, and project across all annexures.
            </p>
          </div>
          {currentUser?.role?.toLowerCase() === "student" && (
            <div className="courses-enrolled-summary">
              <GraduationCap size={21} />
              <div>
                <strong>{myEnrollments.length}</strong>
                <span>Courses enrolled</span>
              </div>
            </div>
          )}
        </div>

        {notice && (
          <div className="courses-notice" role="status">
            <CheckCircle2 size={18} />
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="Dismiss notification"
            >
              <X size={17} />
            </button>
          </div>
        )}

        {/* Toolbar: Filters */}
        <div className="courses-toolbar">
          <label className="courses-search">
            <Search size={19} />
            <input
              type="search"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search title, skills, vertical..."
              aria-label="Search catalogue"
            />
            {search && (
              <button type="button" onClick={() => { setSearch(""); setPage(1); }} aria-label="Clear search">
                <X size={16} />
              </button>
            )}
          </label>

          <div className="courses-filter-group" aria-label="Filter by item type">
            {FILTER_ITEM_TYPES.map((filter) => (
              <button
                type="button"
                key={filter}
                className={itemType === filter.toLowerCase() || (filter === "All Types" && !itemType) ? "active" : ""}
                onClick={() => {
                  setItemType(filter === "All Types" ? "" : filter.toLowerCase());
                  setPage(1);
                }}
              >
                {filter}
              </button>
            ))}
          </div>

          <div className="courses-filter-group" aria-label="Filter by section">
            {sectionsWithCounts.map((section) => {
              const active = annexure === section.annexure && category === section.category;
              const Icon = section.icon;
              return (
                <button
                  type="button"
                  key={section.key}
                  className={active ? "active section-filter" : "section-filter"}
                  onClick={() => {
                    setAnnexure(active ? "" : section.annexure);
                    setCategory(active ? "" : section.category);
                    // Clear incompatible itemType filter when selecting a section
                    setItemType(active ? "" : section.itemType);
                    setPage(1);
                  }}
                >
                  <Icon size={16} />
                  <span>{section.label}</span>
                  {active && <span className="section-count">{section.count}</span>}
                </button>
              );
            })}
          </div>

          <label className="courses-level-select">
            <span className="sr-only">Language</span>
            <select value={language || ""} onChange={(e) => { setLanguage(e.target.value); setPage(1); }}>
              {LANGUAGES.map((item) => (
                <option key={item} value={item === "All Languages" ? "" : item}>{item}</option>
              ))}
            </select>
          </label>

          <label className="courses-level-select">
            <span className="sr-only">Vertical</span>
            <select value={vertical || ""} onChange={(e) => { setVertical(e.target.value); setPage(1); }}>
              <option value="">All Verticals</option>
              {availableVerticals.map((v) => (<option key={v} value={v}>{v}</option>))}
            </select>
          </label>

          <label className="courses-level-select">
            <span className="sr-only">Credits</span>
            <select value={credits || ""} onChange={(e) => { setCredits(e.target.value); setPage(1); }}>
              <option value="">All Credits</option>
              {availableCredits.map((c) => (<option key={c} value={c}>{c}</option>))}
            </select>
          </label>

          <button type="button" className="courses-filter-reset" onClick={handleClearFilters}>
            <Filter size={16} /> Reset Filters
          </button>
        </div>

        {/* Duration filters */}
        <div className="courses-duration-filters">
          <label>
            <span>Min Hours</span>
            <input type="number" min="0" value={minHours} onChange={(e) => { setMinHours(e.target.value); setPage(1); }} placeholder="0" />
          </label>
          <label>
            <span>Max Hours</span>
            <input type="number" min="0" value={maxHours} onChange={(e) => { setMaxHours(e.target.value); setPage(1); }} placeholder="0" />
          </label>
          <label>
            <span>Min Weeks</span>
            <input type="number" min="0" value={minWeeks} onChange={(e) => { setMinWeeks(e.target.value); setPage(1); }} placeholder="0" />
          </label>
          <label>
            <span>Max Weeks</span>
            <input type="number" min="0" value={maxWeeks} onChange={(e) => { setMaxWeeks(e.target.value); setPage(1); }} placeholder="0" />
          </label>
        </div>

        {/* Results line (only after data loads) */}
        {!isLoading && !loadError && (
          <div className="courses-results-line">
            <span>
              Showing <strong>{courses.length}</strong> of <strong>{total}</strong>{" "}
              catalogue records
            </span>
            {(search || itemType || annexure || category || language || vertical || credits || minHours || maxHours || minWeeks || maxWeeks) && (
              <button type="button" onClick={handleClearFilters}>Clear all filters</button>
            )}
          </div>
        )}

        {/* Loading skeleton cards */}
        {isLoading && !loadError && (
          <div className="courses-loading-skeleton">
            <div className="course-skeleton">
              <div className="skeleton-top">
                <span className="skeleton-badge"></span>
                <span className="skeleton-credits"></span>
              </div>
              <div className="skeleton-body">
                <span className="skeleton-category"></span>
                <h3 className="skeleton-title"></h3>
                <p className="skeleton-desc"></p>
                <div className="skeleton-meta">
                  <span className="skeleton-meta-item"></span>
                  <span className="skeleton-meta-item"></span>
                </div>
                <div className="skeleton-skills">
                  <span className="skeleton-skill"></span>
                  <span className="skeleton-skill"></span>
                </div>
              </div>
              <div className="skeleton-footer">
                <span className="skeleton-button"></span>
                <span className="skeleton-button"></span>
              </div>
            </div>
            <div className="course-skeleton">
              <div className="skeleton-top">
                <span className="skeleton-badge"></span>
                <span className="skeleton-credits"></span>
              </div>
              <div className="skeleton-body">
                <span className="skeleton-category"></span>
                <h3 className="skeleton-title"></h3>
                <p className="skeleton-desc"></p>
                <div className="skeleton-meta">
                  <span className="skeleton-meta-item"></span>
                  <span className="skeleton-meta-item"></span>
                </div>
                <div className="skeleton-skills">
                  <span className="skeleton-skill"></span>
                  <span className="skeleton-skill"></span>
                </div>
              </div>
              <div className="skeleton-footer">
                <span className="skeleton-button"></span>
                <span className="skeleton-button"></span>
              </div>
            </div>
            <div className="course-skeleton">
              <div className="skeleton-top">
                <span className="skeleton-badge"></span>
                <span className="skeleton-credits"></span>
              </div>
              <div className="skeleton-body">
                <span className="skeleton-category"></span>
                <h3 className="skeleton-title"></h3>
                <p className="skeleton-desc"></p>
                <div className="skeleton-meta">
                  <span className="skeleton-meta-item"></span>
                  <span className="skeleton-meta-item"></span>
                </div>
                <div className="skeleton-skills">
                  <span className="skeleton-skill"></span>
                  <span className="skeleton-skill"></span>
                </div>
              </div>
              <div className="skeleton-footer">
                <span className="skeleton-button"></span>
                <span className="skeleton-button"></span>
              </div>
            </div>
          </div>
        )}

        {/* Error state with Retry */}
        {loadError && !isLoading && (
          <div className="courses-error-state">
            <p className="auth-message" role="alert">{loadError}</p>
            <button type="button" onClick={() => { setLoadError(""); loadCoursesRef.current?.(); }}>
              Retry
            </button>
          </div>
        )}

        {!isLoading && !loadError && courses.length > 0 ? (
          <div className="courses-grid">
            {courses.map((item) => {
              const enrolled = isEnrolled(item.id);
              const duration = formatDuration(item);
              const meta = formatMeta(item);
              return (
                <article className="course-card" key={item.id}>
                  <div className="course-card-top">
                    <span className={`course-type-badge ${item.item_type}`}>
                      {item.item_type === "internship" ? "INTERNSHIP" : item.item_type === "project" ? "PROJECT" : "COURSE"}
                    </span>
                    {item.credits && (
                      <span className="course-credit-badge">
                        <Award size={14} /> {item.credits} Credits
                      </span>
                    )}
                  </div>

                  <div className="course-card-body">
                    <span className="course-category">
                      {item.source_category || item.item_type.toUpperCase()}
                    </span>
                    <h3>{item.title}</h3>
                    {item.description && <p className="course-description">{item.description}</p>}
                    {item.language && (
                      <span className="course-language">
                        <Globe size={14} /> {item.language}
                      </span>
                    )}

                    <div className="course-meta">
                      {duration && (
                        <span><Clock3 size={15} /> {duration}</span>
                      )}
                      {meta.length > 0 && (
                        <span>{meta.join(" • ")}</span>
                      )}
                    </div>

                    {item.skills && (
                      <div className="course-skills" aria-label="Skills">
                        {item.skills.split(",").map((s) => s.trim()).filter(Boolean).map((skill) => (
                          <span key={skill}>{skill}</span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="course-card-footer">
                    {item.item_type === "course" && !enrolled ? (
                      <button
                        type="button"
                        className="course-enroll-button"
                        onClick={() => handleEnroll(item)}
                      >
                        Enroll now <ArrowRight size={16} />
                      </button>
                    ) : item.item_type === "course" && enrolled ? (
                      <button
                        type="button"
                        className="course-enroll-button enrolled"
                        onClick={() => navigate("/student-dashboard")}
                      >
                        Enrolled <CheckCircle2 size={16} />
                      </button>
                    ) : null}
                    {(item.item_type === "internship" || item.item_type === "project") && !isApplied(item.id) ? (
                      <button
                        type="button"
                        className="course-apply-button"
                        onClick={() => handleApply(item)}
                      >
                        Apply Now <ArrowRight size={16} />
                      </button>
                    ) : (item.item_type === "internship" || item.item_type === "project") && isApplied(item.id) ? (
                      <button
                        type="button"
                        className="course-enroll-button enrolled"
                        onClick={() => navigate("/student-dashboard")}
                        disabled
                      >
                        {getApplicationStatus(item.id) === "approved" ? "Approved" : getApplicationStatus(item.id) === "rejected" ? "Rejected" : "Applied"}
                        {getApplicationStatus(item.id) === "approved" ? <CheckCircle2 size={16} /> : <Clock3 size={16} />}
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        ) : !isLoading && !loadError ? (
          <div className="courses-empty-state">
            <Search size={34} />
            <h3>No matching records found</h3>
            <p>Try a different keyword or clear your filters to see all catalogue records.</p>
            <button type="button" onClick={handleClearFilters}>Show all records</button>
          </div>
        ) : null}

        {/* Pagination */}
        {total > limit && (
          <div className="courses-pagination">
            <button
              type="button"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              ← Prev
            </button>
            <span>Page {page} of {Math.ceil(total / limit)}</span>
            <button
              type="button"
              disabled={page * limit >= total}
              onClick={() => setPage(page + 1)}
            >
              Next →
            </button>
          </div>
        )}

        <section className="courses-career-banner">
          <div>
            <span className="courses-kicker">YOUR NEXT STEP STARTS HERE</span>
            <h2>Learn a skill. Build a project. Grow your confidence.</h2>
            <p>
              Explore the course curriculum and use your student dashboard to
              track your enrollments.
            </p>
          </div>
          <button type="button" onClick={() => navigate("/student-dashboard")}>
            Student dashboard <ArrowRight size={17} />
          </button>
        </section>
      </section>

      {/* Enrollment confirmation modal */}
      {(enrollPendingItem || autoEnrollItem) && (
        <div
          className="enroll-modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setEnrollPendingItem(null);
              setAutoEnrollItem(null);
            }
          }}
        >
          <section className="enroll-modal" role="dialog" aria-modal="true" aria-labelledby="enroll-confirm-title">
            <button
              type="button"
              className="enroll-modal-close"
              onClick={() => { setEnrollPendingItem(null); setAutoEnrollItem(null); }}
              aria-label="Close"
            >
              <X size={20} />
            </button>
            <span className="enroll-modal-label">
              <Zap size={15} /> Confirm Enrolment
            </span>
            <h2 id="enroll-confirm-title">
              Enrol in <span style={{ color: "#e6b85c" }}>{(enrollPendingItem || autoEnrollItem)?.title}</span>?
            </h2>
            <div className="enroll-modal-fields">
              <div className="enroll-modal-field">
                <span className="field-label">STUDENT</span>
                <span className="field-value">{currentUser?.fullName || currentUser?.full_name || "Not provided"}</span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">EMAIL</span>
                <span className="field-value">{currentUser?.email || "Not provided"}</span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">COURSE</span>
                <span className="field-value" style={{ color: "#E9B957", fontWeight: 700 }}>
                  {(enrollPendingItem || autoEnrollItem)?.title}
                </span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">CATEGORY</span>
                <span className="field-value">
                  {(enrollPendingItem || autoEnrollItem)?.source_category || (enrollPendingItem || autoEnrollItem)?.item_type?.toUpperCase()}
                </span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">LANGUAGE</span>
                <span className="field-value">
                  {(enrollPendingItem || autoEnrollItem)?.language || "Not specified"}
                </span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">DURATION</span>
                <span className="field-value">
                  {formatDuration(enrollPendingItem || autoEnrollItem) || "Not specified"}
                </span>
              </div>
              {(enrollPendingItem || autoEnrollItem)?.credits && (
                <div className="enroll-modal-field">
                  <span className="field-label">CREDITS</span>
                  <span className="field-value">
                    {(enrollPendingItem || autoEnrollItem)?.credits} Credits
                  </span>
                </div>
              )}
            </div>
            <div className="enroll-modal-actions" style={{ gap: 10 }}>
              <button type="button" className="enroll-modal-cancel" onClick={() => { setEnrollPendingItem(null); setAutoEnrollItem(null); }}>
                Cancel
              </button>
              <button type="button" className="enroll-modal-confirm" onClick={() => confirmEnroll(enrollPendingItem || autoEnrollItem)} disabled={isEnrolling}>
                {isEnrolling ? (<> <Loader2 size={15} className="enroll-spin" /> Confirming...</>) : (<>Confirm Enrolment <ArrowRight size={17} /></>)}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Enrolment success modal */}
      {enrollmentReceipt && (
        <div className="enroll-modal-backdrop" role="presentation" onMouseDown={(e) => {
          if (e.target === e.currentTarget) setEnrollmentReceipt(null);
        }}>
          <section className="enroll-modal" role="dialog" aria-modal="true" aria-labelledby="enroll-receipt-title">
            <button type="button" className="enroll-modal-close" onClick={() => setEnrollmentReceipt(null)} aria-label="Close">
              <X size={20} />
            </button>
            <span className="enroll-modal-label">
              <CheckCircle2 size={15} style={{ color: "#22c55e" }} /> Enrolment Successful
            </span>
            <h2 id="enroll-receipt-title">
              Congratulations! Enrolment Successful
            </h2>
            <p className="enroll-modal-success-message">
              You have successfully enrolled in this course.
            </p>
            <div className="enroll-modal-fields">
              <div className="enroll-modal-field">
                <span className="field-label">STUDENT</span>
                <span className="field-value">{enrollmentReceipt.studentName}</span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">COURSE</span>
                <span className="field-value" style={{ color: "#E9B957", fontWeight: 700 }}>
                  {enrollmentReceipt.courseTitle}
                </span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">STATUS</span>
                <span className="field-value" style={{ color: "#22c55e", fontWeight: 700 }}>
                  Enrolled
                </span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">ENROLLED ON</span>
                <span className="field-value">
                  {new Date(enrollmentReceipt.enrolledAt).toLocaleDateString()}
                </span>
              </div>
            </div>
            <div className="enroll-modal-actions" style={{ gap: 10 }}>
              <button type="button" className="enroll-modal-cancel" onClick={() => { setEnrollmentReceipt(null); }}>
                Continue Browsing
              </button>
              <button type="button" className="enroll-modal-confirm" onClick={() => { setEnrollmentReceipt(null); navigate("/student-dashboard"); }}>
                View My Courses <ArrowRight size={17} />
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Catalogue application confirmation modal */}
      {applicationPendingItem && (
        <div
          className="enroll-modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setApplicationPendingItem(null);
          }}
        >
          <section className="enroll-modal" role="dialog" aria-modal="true" aria-labelledby="apply-confirm-title">
            <button
              type="button"
              className="enroll-modal-close"
              onClick={() => setApplicationPendingItem(null)}
              aria-label="Close"
            >
              <X size={20} />
            </button>
            <span className="enroll-modal-label">
              <FileText size={15} /> Confirm Application
            </span>
            <h2 id="apply-confirm-title">
              Apply for <span style={{ color: "#e6b85c" }}>{applicationPendingItem.title}</span>?
            </h2>
            <div className="enroll-modal-fields">
              <div className="enroll-modal-field">
                <span className="field-label">STUDENT</span>
                <span className="field-value">{currentUser?.fullName || currentUser?.full_name || "Not provided"}</span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">EMAIL</span>
                <span className="field-value">{currentUser?.email || "Not provided"}</span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">ITEM TYPE</span>
                <span className="field-value" style={{ color: "#E9B957", fontWeight: 700 }}>
                  {applicationPendingItem.item_type.charAt(0).toUpperCase() + applicationPendingItem.item_type.slice(1)}
                </span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">COURSE / PROJECT</span>
                <span className="field-value">
                  {applicationPendingItem.title}
                </span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">CATEGORY</span>
                <span className="field-value">
                  {applicationPendingItem.source_category || applicationPendingItem.item_type.toUpperCase()}
                </span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">LANGUAGE</span>
                <span className="field-value">
                  {applicationPendingItem.language || "Not specified"}
                </span>
              </div>
              {applicationPendingItem.duration && (
                <div className="enroll-modal-field">
                  <span className="field-label">DURATION</span>
                  <span className="field-value">
                    {formatDuration(applicationPendingItem)}
                  </span>
                </div>
              )}
              {applicationPendingItem.credits && (
                <div className="enroll-modal-field">
                  <span className="field-label">CREDITS</span>
                  <span className="field-value">
                    {applicationPendingItem.credits} Credits
                  </span>
                </div>
              )}
              {applicationPendingItem.skills && (
                <div className="enroll-modal-field">
                  <span className="field-label">SKILLS</span>
                  <span className="field-value">
                    {applicationPendingItem.skills}
                  </span>
                </div>
              )}
            </div>
            <div className="enroll-modal-actions" style={{ gap: 10 }}>
              <button type="button" className="enroll-modal-cancel" onClick={() => setApplicationPendingItem(null)}>
                Cancel
              </button>
              <button type="button" className="enroll-modal-confirm" onClick={() => confirmApply(applicationPendingItem)} disabled={isApplying}>
                {isApplying ? (<> <Loader2 size={15} className="enroll-spin" /> Applying...</>) : (<>Confirm Application <ArrowRight size={17} /></>)}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Catalogue application success modal */}
      {applicationReceipt && (
        <div className="enroll-modal-backdrop" role="presentation" onMouseDown={(e) => {
          if (e.target === e.currentTarget) setApplicationReceipt(null);
        }}>
          <section className="enroll-modal" role="dialog" aria-modal="true" aria-labelledby="apply-receipt-title">
            <button type="button" className="enroll-modal-close" onClick={() => setApplicationReceipt(null)} aria-label="Close">
              <X size={20} />
            </button>
            <span className="enroll-modal-label">
              <CheckCircle2 size={15} style={{ color: "#22c55e" }} /> Application Submitted
            </span>
            <h2 id="apply-receipt-title">
              Application Submitted Successfully
            </h2>
            <p className="enroll-modal-success-message">
              Your application has been received and is pending review.
            </p>
            <div className="enroll-modal-fields">
              <div className="enroll-modal-field">
                <span className="field-label">STUDENT</span>
                <span className="field-value">{applicationReceipt.studentName}</span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">ITEM TYPE</span>
                <span className="field-value" style={{ color: "#E9B957", fontWeight: 700 }}>
                  {applicationReceipt.itemType.charAt(0).toUpperCase() + applicationReceipt.itemType.slice(1)}
                </span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">ITEM</span>
                <span className="field-value">{applicationReceipt.courseTitle}</span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">STATUS</span>
                <span className="field-value" style={{ color: "#f59e0b", fontWeight: 700 }}>
                  Pending
                </span>
              </div>
              <div className="enroll-modal-field">
                <span className="field-label">APPLIED ON</span>
                <span className="field-value">
                  {new Date(applicationReceipt.appliedAt).toLocaleDateString()}
                </span>
              </div>
            </div>
            <div className="enroll-modal-actions" style={{ gap: 10 }}>
              <button type="button" className="enroll-modal-cancel" onClick={() => { setApplicationReceipt(null); }}>
                Continue Browsing
              </button>
              <button type="button" className="enroll-modal-confirm" onClick={() => { setApplicationReceipt(null); navigate("/student-dashboard"); }}>
                View My Applications <ArrowRight size={17} />
              </button>
            </div>
          </section>
        </div>
      )}

    </main>
  );
}
