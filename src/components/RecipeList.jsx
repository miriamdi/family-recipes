import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useNavigate } from 'react-router-dom';
import AddRecipe from './AddRecipe';
import styles from './RecipeList.module.css';
import Skeleton from './Skeleton';
import { supabase, useSupabase } from '../lib/supabaseClient';
import { splitTitleEmoji, resolveTitleEmoji, displayTitle } from '../lib/emojiUtils';
import { formatMinutesHebrew, servingsFromRow } from '../lib/formatUtils';
import { getFamilyKey } from '../lib/familySubmit';
import { isAdminUser } from '../lib/config';
import WeeklyMenu from './WeeklyMenu';
import { poolFor } from '../lib/meals';
import { logSearch, fetchRecipeViews } from '../lib/analytics';
import Icon from './Icon';
import { isTutorialCategory, splitSteps, parseMedia } from '../lib/tutorial';

// One-color line icon before each category title
const CATEGORY_ICON = {
  'מאפים ולחמים': 'bread',
  'מנות פתיחה': 'plate',
  'סלטים': 'salad',
  'מרקים': 'soup',
  'עיקריות': 'utensils',
  'תוספות': 'carrot',
  'קינוחים': 'cake',
  'משקאות': 'drink',
  'מדריכים': 'book',
};

export default function RecipeList({ onSelectRecipe, user, displayName, userLoading }) {
  // start empty — when Supabase is configured we'll load DB results; otherwise load local fallback
  const [allRecipes, setAllRecipes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [recipeImages, setRecipeImages] = useState({});  // recipe_id -> array of images
  const [reactions, setReactions] = useState({});
  const [viewCounts, setViewCounts] = useState({});   // recipe_id -> times opened

  useEffect(() => {
    let alive = true;
    fetchRecipeViews().then(v => { if (alive) setViewCounts(v); });
    return () => { alive = false; };
  }, []);
  const [sortBy, setSortBy] = useState('recommended');
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('');
  const [activeTag, setActiveTag] = useState('');

  // Count a search once the typing has paused (for the stats page).
  useEffect(() => {
    if (searchQuery.trim().length < 2) return;
    const t = setTimeout(() => logSearch(searchQuery), 1500);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const navigate = useNavigate();

  useEffect(() => {
    loadRecipes();
  }, []);

  const loadRecipes = async () => {
    try {
      if (useSupabase && supabase) {
        const { data: dbRecipes, error: rErr } = await supabase
          .from('recipes')
          .select('*')
          .order('created_at', { ascending: false });

        if (rErr) {
          console.error('[loadRecipes] Supabase fetch error:', rErr.code, rErr.message);
          throw rErr;
        }

        console.debug('[loadRecipes] fetched from supabase:', (dbRecipes || []).length, 'rows', (dbRecipes || []).slice(0,5).map(r => ({ id: r.id, title: r.title })));

        // Fetch all recipe images
        const { data: allImages, error: imgsErr } = await supabase
          .from('recipe_images')
          .select('recipe_id, id, image_url, uploaded_by_user_name');

        if (imgsErr) {
          console.warn('[loadRecipes] Recipe images fetch warning:', imgsErr.message);
        }

        // Group images by recipe_id
        const imagesMap = {};
        (allImages || []).forEach(img => {
          if (!imagesMap[img.recipe_id]) {
            imagesMap[img.recipe_id] = [];
          }
          imagesMap[img.recipe_id].push(img);
        });

        // Images inside the text of a guide count too: for the card preview and for "recommended" (photos first)
        (dbRecipes || []).forEach(r => {
          const inText = splitSteps(r.steps).media.filter(url => parseMedia(url).type === 'image');
          if (inText.length) imagesMap[r.id] = [...(imagesMap[r.id] || []), ...inText.map(url => ({ image_url: url }))];
        });

        setRecipeImages(imagesMap);

        const { data: rx, error: rxErr } = await supabase
          .from('reactions')
          .select('*');

        if (rxErr) {
          console.warn('[loadRecipes] Reactions fetch warning (non-blocking):', rxErr.message);
        }

        const reactionsMap = {};
        (rx || []).forEach(row => {
          reactionsMap[row.recipe_id] = {
            likes: row.likes || 0,
            liked: Boolean(localStorage.getItem('liked_' + row.recipe_id))
          };
        });

        setReactions(reactionsMap);

        const mapped = (dbRecipes || []).map(r => ({
          ...r,
          id: r.id,
          prepTime: r.prep_time,
          cookTime: r.cook_time,
          prep_time_text: r.prep_time_text,
          cook_time_text: r.cook_time_text,
          servings: servingsFromRow(r)
        }));

        setAllRecipes(mapped);
        setLoading(false);
        return;
      }
    } catch (err) {
      console.error('[loadRecipes] Error loading from Supabase:', err.message || err);
      // If RLS is the issue, log it explicitly
      if (err.code === 'PGRST001' || err.code === 'AUTH') {
        console.error('[loadRecipes] RLS policy issue detected — ensure "allow select recipes" policy exists and is enabled.');
      }
    }

    // Local fallback: empty list (not importing recipes.json—app uses localStorage or Supabase only)
    setAllRecipes([]);
    setRecipeImages({});
    setLoading(false);
  };

  const handleRecipeAdded = (newRecipe, opts = { refetch: false }) => {
    // optimistic UI: prepend inserted recipe returned from Supabase or local fallback
    if (newRecipe && newRecipe.id) {
      setAllRecipes(prev => {
        if (prev.find(r => String(r.id) === String(newRecipe.id))) return prev;
        return [{ ...newRecipe }, ...prev];
      });
    }

    // if requested, re-fetch from Supabase to reconcile eventual consistency / RLS behavior
    if (opts.refetch && useSupabase && supabase) {
      // small delay to allow DB to become consistent
      setTimeout(() => loadRecipes(), 900);
      return;
    }

    // otherwise ensure UI matches server by reloading once
    if (!newRecipe) loadRecipes();
  };

  const handleReaction = async (e, id) => {
    e.stopPropagation();
    try {
      const likedKey = 'liked_' + id;
      const currentlyLiked = !!localStorage.getItem(likedKey);
      // 1) If Supabase client is available, use it
      if (useSupabase && supabase) {
        const { data: row, error: rowErr } = await supabase.from('reactions').select('*').eq('recipe_id', id).maybeSingle();
        if (rowErr && rowErr.code !== 'PGRST116') { /* ignore not found */ }
        const currentLikes = row?.likes || 0;
        const nextLikes = currentlyLiked ? Math.max(0, currentLikes - 1) : currentLikes + 1;
        const upsert = { recipe_id: id, likes: nextLikes };
        const { error: upErr } = await supabase.from('reactions').upsert(upsert, { onConflict: ['recipe_id'] });
        if (upErr) throw upErr;
        if (currentlyLiked) localStorage.removeItem(likedKey); else localStorage.setItem(likedKey, '1');
        setReactions(prev => ({ ...prev, [id]: { likes: nextLikes, liked: !currentlyLiked } }));
        return;
      }

      // 2) Fallback to localStorage-only behavior
      const cur = JSON.parse(localStorage.getItem('recipeReactions') || '{}');
      const entry = cur[id] || { likes: 0 };
      if (entry.liked) {
        entry.likes = Math.max(0, entry.likes - 1);
        entry.liked = false;
      } else {
        entry.likes = (entry.likes || 0) + 1;
        entry.liked = true;
      }
      cur[id] = entry;
      setReactions(prev => ({ ...prev, [id]: entry }));
      localStorage.setItem('recipeReactions', JSON.stringify(cur));

    } catch (err) {
      console.error('Reaction error', err);
      // show unobtrusive feedback in dev; avoid leaking details in prod
    }
  };

  const getStableRandomImage = (images, recipeId) => {
    // Use recipe ID as a seed for stable-ish random selection
    // This way the same recipe always shows the same preview image on the same page load
    if (!Array.isArray(images) || images.length === 0) return null;
    const hash = recipeId.split('').reduce((h, c) => ((h << 5) - h) + c.charCodeAt(0), 0);
    const index = Math.abs(hash) % images.length;
    return images[index];
  };


  const getRecipeTimeText = (recipe) => {
    // Accept multiple possible property names from different sources
    const txt = recipe.cook_time_text ?? recipe.cookTimeText ?? recipe.cook_time ?? null;
    if (typeof txt === 'string' && txt.trim()) return txt;
    const cook = recipe.cookTime ?? recipe.cook_time ?? null;
    const prep = recipe.prepTime ?? recipe.prep_time ?? null;
    // 0 means the time was left empty: fall back to the work time, then to "unknown"
    return formatMinutesHebrew(cook) || formatMinutesHebrew(prep) || '—';
  };

  const getServingsText = (recipe) => {
    const txt = recipe.servings_text ?? recipe.servingsText ?? null;
    if (typeof txt === 'string' && txt.trim()) return txt;
    if (recipe.servings != null) return String(recipe.servings);
    return '—';
  };

  // Prepare filtered list and groups for rendering
  const filteredRecipes = (allRecipes || []).filter(r => {
    if (activeCategory && String(r.category || '').trim() !== String(activeCategory).trim()) return false;
    if (activeTag && Array.isArray(r.tags) && !r.tags.map(t => String(t).toLowerCase()).includes(String(activeTag).toLowerCase())) return false;
    if (activeTag && !r.tags) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const inTitle = String(r.title || '').toLowerCase().includes(q);
      const inDesc = String(r.description || '').toLowerCase().includes(q);
      const inTags = Array.isArray(r.tags) && r.tags.join(' ').toLowerCase().includes(q);
      const inIngredients = Array.isArray(r.ingredients) && r.ingredients.join(' ').toLowerCase().includes(q);
      // Guides are mostly text, so search inside it too
      const inText = isTutorialCategory(r.category) && splitSteps(r.steps).lines.join(' ').toLowerCase().includes(q);
      if (!(inTitle || inDesc || inTags || inIngredients || inText)) return false;
    }
    return true;
  });

  const getLikes = (r) => (reactions[r.id] && reactions[r.id].likes) || 0;
  const byName = (a, b) => splitTitleEmoji(a.title).name.localeCompare(splitTitleEmoji(b.title).name, 'he');
  const byNewest = (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''));

  const sortedRecipes = [...filteredRecipes];
  if (sortBy === 'name') sortedRecipes.sort(byName);
  else if (sortBy === 'popularity') sortedRecipes.sort((a, b) => (getLikes(b) - getLikes(a)) || byName(a, b));
  else if (sortBy === 'newest') sortedRecipes.sort(byNewest);
  else if (sortBy === 'recommended') {
    // Recipes with a photo first, then without; newest first inside each group
    const hasPhoto = (r) => ((recipeImages[r.id] || []).length > 0 ? 1 : 0);
    sortedRecipes.sort((a, b) => (hasPhoto(b) - hasPhoto(a)) || byNewest(a, b));
  }

  const groups = {};
  (filteredRecipes || []).forEach(r => {
    const catRaw = (r.category || '').trim();
    const cat = catRaw || 'אחרים';
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(r);
  });



  // Category order for the "by category" view; any other categories go into 'אחרים' at the end
  const CATEGORY_ORDER = ['מאפים ולחמים', 'מנות פתיחה', 'סלטים', 'מרקים', 'עיקריות', 'תוספות', 'קינוחים', 'משקאות', 'מדריכים'];
  const otherCats = Object.keys(groups).filter(c => !CATEGORY_ORDER.includes(c) && c !== 'אחרים').sort((a, b) => a.localeCompare(b));
  const categoryOrder = CATEGORY_ORDER.filter(cat => groups[cat]);
  if (groups['אחרים'] || otherCats.length) categoryOrder.push('אחרים');

  const jumpToCategory = (cat) => {
    setCatMenuOpen(false);
    const el = document.getElementById(`cat-${cat}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className={styles.recipeList}>

      <div className={styles.listControls}>
        {userLoading ? (
          <div style={{ textAlign: 'center', margin: '2em 0', fontSize: '1.2em' }}>טוען נתוני התחברות...</div>
        ) : user ? (
          <AddRecipe
            onRecipeAdded={handleRecipeAdded}
            recipes={allRecipes}
            user={user}
            displayName={displayName}
            userLoading={userLoading}
          />
        ) : getFamilyKey() ? (
          <Link to="/send" className={styles.primaryLink}>
            <Icon name="send" /> שליחת מתכון
          </Link>
        ) : (
          <div className={styles.hint}>
            התחברו כדי להוסיף מתכונים
          </div>
        )}
        {user && getFamilyKey() && (
          <Link to="/send" className={styles.textLink}><Icon name="send" /> שליחה מהירה (טקסט/תמונה)</Link>
        )}
        {isAdminUser(user) && (
          <Link to="/inbox" className={styles.textLink}><Icon name="inbox" /> מתכונים שנשלחו</Link>
        )}

        <div className={styles.searchRow}>
          <input
            placeholder="חיפוש"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className={styles.searchInput}
          />
          <button onClick={() => { setSearchQuery(''); setActiveCategory(''); setActiveTag(''); }} className={styles.ghostButton}>נקה</button>
        </div>

        <div className={styles.randomRow}>
          <button className={styles.randomButton} onClick={() => {
            // A random recipe is never a guide, unless guides are all that is shown
            const shown = filteredRecipes.length ? filteredRecipes : allRecipes;
            const dishes = shown.filter(r => !isTutorialCategory(r.category));
            const pool = dishes.length ? dishes : shown;
            if (!pool || pool.length === 0) return;
            const choice = pool[Math.floor(Math.random() * pool.length)];
            navigate(`/recipe/${choice.id}`);
          }}><Icon name="dice" /> <span className={styles.twoLines}><span>מתכון</span><span>אקראי</span></span></button>
          {[['lunch', 'sun', 'לארוחת צהריים', 'לצהריים'], ['dinner', 'moon', 'לארוחת ערב', 'לערב']].map(([kind, icon, label, short]) => (
            <button key={kind} className={styles.randomButton} onClick={() => {
              const pool = poolFor(kind, allRecipes);
              if (pool.length === 0) return;
              const choice = pool[Math.floor(Math.random() * pool.length)];
              navigate(`/recipe/${choice.id}`);
            }}><Icon name={icon} /> <span className={styles.twoLines}><span>רעיון</span><span className={styles.longLabel}>{label}</span><span className={styles.shortLabel}>{short}</span></span></button>
          ))}
        </div>

        <div className={styles.menuRow}>
          <WeeklyMenu recipes={allRecipes} recipesLoading={loading} user={user} />
        </div>

        <div className={styles.sortContainer}>
          <label className={styles.sortLabel}>סדר לפי:</label>
          <select className={styles.sortSelect} value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="recommended">מומלץ</option>
            <option value="category">קטגוריה</option>
            <option value="newest">חדש ביותר</option>
            <option value="name">שם (א-ת)</option>
            <option value="popularity">פופולריות</option>
          </select>
        </div>
      </div>


      {loading ? (
        <Skeleton count={6} />
      ) : (
        <div>
        {sortBy === 'category' ? (
          <div>
            {(() => {
              const elements = categoryOrder;
              return elements.map(cat => (
                <div key={cat} id={`cat-${cat}`} className={styles.categorySection} style={{ marginBottom: 24 }}>
                  <h2 className={styles.categoryTitle} style={{ cursor: 'pointer' }} onClick={() => setActiveCategory(cat === activeCategory ? '' : cat)}><Icon name={CATEGORY_ICON[cat] || 'sparkle'} className={styles.categoryIcon} /> {cat}</h2>
                  <div className={styles.recipesGrid}>
                    {(cat === 'אחרים' ? [ ...(groups['אחרים'] || []), ...otherCats.flatMap(c => groups[c] || []) ] : groups[cat] || []).map((recipe) => {
                      const r = reactions[recipe.id] || { likes: 0 };
                      const images = recipeImages[recipe.id] || [];
                      const previewImage = images.length > 0 ? getStableRandomImage(images, recipe.id) : null;
                      const titleEmoji = resolveTitleEmoji(recipe.title, recipe.image);

                      return (
                        <Link to={`/recipe/${recipe.id}`} key={recipe.id} className={styles.recipeCard}>
                          {previewImage ? (
                            <div className={styles.previewImage}><img src={previewImage.image_url} alt={displayTitle(recipe.title)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>
                          ) : titleEmoji ? (
                            <div className={styles.previewEmoji}><span>{titleEmoji}</span></div>
                          ) : null}

                          <h3 className={styles.cardTitle}>{displayTitle(recipe.title, recipe.image)}</h3>
                          <p className={styles.recipeDescription}>{recipe.description}</p>

                          <div className={styles.recipeMeta}>
                            {getRecipeTimeText(recipe) !== '—' && <span><Icon name="clock" className="tint-accent" /> {getRecipeTimeText(recipe)}</span>}
                            {getServingsText(recipe) !== '—' && <span><Icon name="users" className="tint-pink" /> {getServingsText(recipe)}</span>}
                          </div>

                          {recipe.profiles?.display_name && (<div className={styles.author}>נוסף ע״י {recipe.profiles.display_name}</div>)}

                          <div style={{ marginTop: 8 }}>
                            {Array.isArray(recipe.tags) && recipe.tags.length > 0 && (
                              <div style={{ marginBottom: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                {recipe.tags.map((t, idx) => (
                                  <button key={idx} onClick={(e) => { e.preventDefault(); setActiveTag(t); }} className={styles.tag}>{t}</button>
                                ))}
                              </div>
                            )}
                            <div className={styles.cardActions}>
                              <button onClick={(e) => handleReaction(e, recipe.id)} className={styles.reactionButton} data-liked={r.liked ? 'true' : undefined} aria-pressed={!!r.liked} aria-label={`לאהוב ${displayTitle(recipe.title)}`}>
                              <Icon name="heart" /> {r.likes || 0}
                            </button>
                              <span className={styles.viewCount} title="צפיות" aria-label={`${viewCounts[recipe.id] || 0} צפיות`}>
                                <Icon name="eye" /> {viewCounts[recipe.id] || 0}
                              </span>
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ));
            })()}
          </div>
        ) : (
          <div className={styles.recipesGrid}>
            {sortedRecipes.map((recipe) => {
              const r = reactions[recipe.id] || { likes: 0 };
              const images = recipeImages[recipe.id] || [];
              const previewImage = images.length > 0 ? getStableRandomImage(images, recipe.id) : null;
              const titleEmoji = resolveTitleEmoji(recipe.title, recipe.image);

              return (
                <Link to={`/recipe/${recipe.id}`} key={recipe.id} className={styles.recipeCard}>
                  {previewImage ? (
                    <div className={styles.previewImage}>
                      <img src={previewImage.image_url} alt={displayTitle(recipe.title)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                  ) : titleEmoji ? (
                    <div className={styles.previewEmoji}><span>{titleEmoji}</span></div>
                  ) : null}

                  <h3 className={styles.cardTitle}>{displayTitle(recipe.title, recipe.image)}</h3>
                  <p className={styles.recipeDescription}>{recipe.description}</p>

                  <div className={styles.recipeMeta}>
                    {getRecipeTimeText(recipe) !== '—' && <span><Icon name="clock" className="tint-accent" /> {getRecipeTimeText(recipe)}</span>}
                    {getServingsText(recipe) !== '—' && <span><Icon name="users" className="tint-pink" /> {getServingsText(recipe)}</span>}
                  </div>

                  {recipe.profiles?.display_name && (
                    <div className={styles.author}>נוסף ע״י {recipe.profiles.display_name}</div>
                  )}

                  <div style={{ marginTop: 8 }}>
                    {Array.isArray(recipe.tags) && recipe.tags.length > 0 && (
                      <div style={{ marginBottom: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                {recipe.tags.map((t, idx) => (
                                  <button key={idx} onClick={(e) => { e.preventDefault(); setActiveTag(t); }} className={styles.tag}>{t}</button>
                                ))}
                      </div>
                    )}
                    <div className={styles.cardActions}>
                      <button onClick={(e) => handleReaction(e, recipe.id)} className={styles.reactionButton} data-liked={r.liked ? 'true' : undefined} aria-pressed={!!r.liked} aria-label={`לאהוב ${displayTitle(recipe.title)}`}>
                      <Icon name="heart" /> {r.likes || 0}
                    </button>
                      <span className={styles.viewCount} title="צפיות" aria-label={`${viewCounts[recipe.id] || 0} צפיות`}>
                        <Icon name="eye" /> {viewCounts[recipe.id] || 0}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
        </div>
      )}

      {/* Floating category menu, phones only (hidden on wide screens in CSS) */}
      {sortBy === 'category' && categoryOrder.length > 1 && (
        <div className={styles.catFloat}>
          {catMenuOpen && <div className={styles.catBackdrop} onClick={() => setCatMenuOpen(false)} />}
          {catMenuOpen && (
            <div className={styles.catMenu} role="menu">
              {categoryOrder.map(cat => (
                <button key={cat} role="menuitem" className={styles.catMenuItem} onClick={() => jumpToCategory(cat)}>
                  <Icon name={CATEGORY_ICON[cat] || 'sparkle'} className={styles.categoryIcon} /> {cat}
                </button>
              ))}
            </div>
          )}
          <button
            className={styles.catFab}
            onClick={() => setCatMenuOpen(o => !o)}
            aria-expanded={catMenuOpen}
            aria-label="קפיצה לקטגוריה"
          >
            <Icon name={catMenuOpen ? 'close' : 'utensils'} /> קטגוריות
          </button>
        </div>
      )}
    </div>
  );
}
