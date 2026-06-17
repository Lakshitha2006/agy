// Global State
let allUpdates = [];
let filteredUpdates = [];
let selectedUpdateId = null;

// DOM Elements
const btnRefresh = document.getElementById('btn-refresh');
const refreshIcon = btnRefresh.querySelector('.icon-spin-target');
const lastUpdatedText = document.getElementById('last-updated-text');
const searchInput = document.getElementById('search-input');
const filterType = document.getElementById('filter-type');
const sortOrder = document.getElementById('sort-order');
const feedSkeleton = document.getElementById('feed-skeleton');
const feedError = document.getElementById('feed-error');
const errorMessage = document.getElementById('error-message');
const feedEmpty = document.getElementById('feed-empty');
const feedContent = document.getElementById('feed-content');
const feedResultsCount = document.getElementById('feed-results-count');
const btnClearFilters = document.getElementById('btn-clear-filters');
const btnClearSearch = document.getElementById('btn-clear-search');
const btnErrorRetry = document.getElementById('btn-error-retry');

// Stats Elements
const valDays = document.getElementById('val-days');
const valFeatures = document.getElementById('val-features');
const valAnnouncements = document.getElementById('val-announcements');
const valIssues = document.getElementById('val-issues');

// Tweet Hub DOM Elements
const tweetPlaceholder = document.getElementById('tweet-placeholder-state');
const tweetComposer = document.getElementById('tweet-composer-state');
const tweetActiveBadge = document.getElementById('tweet-active-badge');
const composerUpdateType = document.getElementById('composer-update-type');
const composerUpdateDate = document.getElementById('composer-update-date');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCount = document.getElementById('char-count');
const charWarningMsg = document.getElementById('char-warning-msg');
const progressRingBar = document.getElementById('progress-ring-bar');
const btnCopyTweet = document.getElementById('btn-copy-tweet');
const btnSendTweet = document.getElementById('btn-send-tweet');
const composerOriginalPreview = document.getElementById('composer-original-preview');
const composerOriginalLink = document.getElementById('composer-original-link');

// Toast Container
const toastContainer = document.getElementById('toast-container');

// Progress Ring Configuration
const progressRingRadius = 8;
const progressRingCircumference = 2 * Math.PI * progressRingRadius;
if (progressRingBar) {
    progressRingBar.style.strokeDasharray = `${progressRingCircumference} ${progressRingCircumference}`;
    progressRingBar.style.strokeDashoffset = progressRingCircumference;
}

// ----------------------------------------------------
// INITIALIZATION
// ----------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
    // Setup event listeners
    btnRefresh.addEventListener('click', () => fetchReleaseNotes(true));
    btnErrorRetry.addEventListener('click', () => fetchReleaseNotes(true));
    btnClearFilters.addEventListener('click', resetFilters);
    btnClearSearch.addEventListener('click', resetFilters);
    
    searchInput.addEventListener('input', applyFiltersAndRender);
    filterType.addEventListener('change', applyFiltersAndRender);
    sortOrder.addEventListener('change', applyFiltersAndRender);
    
    // Tweet composer keyboard events
    tweetTextarea.addEventListener('input', handleTweetTextareaInput);
    btnCopyTweet.addEventListener('click', copyTweetText);
    btnSendTweet.addEventListener('click', launchTweetIntent);
    
    // Load initial data
    fetchReleaseNotes(false);
});

// ----------------------------------------------------
// API & DATA FETCHING
// ----------------------------------------------------
async function fetchReleaseNotes(isActiveRefresh = false) {
    setLoadingState(true);
    
    try {
        const response = await fetch('/api/release-notes');
        const data = await response.json();
        
        if (data.success) {
            // Process and Parse all entries
            allUpdates = processEntries(data.entries);
            
            // Render UI
            applyFiltersAndRender();
            updateStats();
            
            // Update timestamp
            const now = new Date();
            const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            lastUpdatedText.textContent = `Updated at ${timeStr}`;
            
            if (isActiveRefresh) {
                showToast('Release notes updated successfully.', 'success');
            }
        } else {
            showErrorState(data.error || 'Failed to parse release notes.');
        }
    } catch (err) {
        showErrorState(err.message || 'Network error fetching release notes.');
    } finally {
        setLoadingState(false);
    }
}

// Parse Atom HTML contents into individual updates
function processEntries(entries) {
    let processedList = [];
    
    entries.forEach(entry => {
        const parsedUpdates = parseEntryContent(entry);
        // Filter out deprecated updates
        const nonDeprecated = parsedUpdates.filter(u => u.type.toLowerCase() !== 'deprecated');
        processedList = processedList.concat(nonDeprecated);
    });
    
    return processedList;
}

function parseEntryContent(entry) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(entry.content, 'text/html');
    const children = Array.from(doc.body.children);
    
    const updates = [];
    let currentUpdate = null;
    
    // If there are no children, fallback to a single general update
    if (children.length === 0) {
        return [{
            id: `${entry.id}-0`,
            date: entry.title,
            updated: entry.updated,
            link: entry.link,
            type: 'General',
            descriptionHtml: entry.content || '<p>No content details provided.</p>',
            descriptionText: entry.content ? doc.body.textContent.trim() : 'No content details provided.',
            originalEntry: entry
        }];
    }
    
    children.forEach((child, idx) => {
        if (child.tagName === 'H3') {
            if (currentUpdate) {
                updates.push(currentUpdate);
            }
            currentUpdate = {
                id: `${entry.id}-${updates.length}`,
                date: entry.title,
                updated: entry.updated,
                link: entry.link,
                type: child.textContent.trim(),
                descriptionHtml: '',
                descriptionText: '',
                originalEntry: entry
            };
        } else {
            if (!currentUpdate) {
                currentUpdate = {
                    id: `${entry.id}-fallback`,
                    date: entry.title,
                    updated: entry.updated,
                    link: entry.link,
                    type: 'General',
                    descriptionHtml: '',
                    descriptionText: '',
                    originalEntry: entry
                };
            }
            currentUpdate.descriptionHtml += child.outerHTML;
            currentUpdate.descriptionText += child.textContent + '\n';
        }
    });
    
    if (currentUpdate) {
        updates.push(currentUpdate);
    }
    
    // Cleanup and format
    return updates.map(u => {
        u.descriptionText = u.descriptionText.trim();
        // Fallback for empty type
        if (!u.type) u.type = 'General';
        return u;
    });
}

// ----------------------------------------------------
// UI RENDERING & FILTERING
// ----------------------------------------------------
function applyFiltersAndRender() {
    const query = searchInput.value.toLowerCase().trim();
    const typeFilter = filterType.value;
    const sortVal = sortOrder.value;
    
    // Filter updates
    filteredUpdates = allUpdates.filter(update => {
        // Search matches type, date, or text
        const matchesSearch = query === '' || 
            update.descriptionText.toLowerCase().includes(query) ||
            update.type.toLowerCase().includes(query) ||
            update.date.toLowerCase().includes(query);
            
        // Type filter matches
        const matchesType = typeFilter === 'all' || 
            update.type.toLowerCase() === typeFilter.toLowerCase();
            
        return matchesSearch && matchesType;
    });
    
    // Sort updates by Date
    filteredUpdates.sort((a, b) => {
        const dateA = new Date(a.updated || 0);
        const dateB = new Date(b.updated || 0);
        return sortVal === 'desc' ? dateB - dateA : dateA - dateB;
    });
    
    // Show/hide Clear Filters link
    if (query !== '' || typeFilter !== 'all') {
        btnClearFilters.style.display = 'inline-block';
    } else {
        btnClearFilters.style.display = 'none';
    }
    
    // Render
    renderFeedList();
}

function renderFeedList() {
    feedContent.innerHTML = '';
    
    if (filteredUpdates.length === 0) {
        feedEmpty.style.display = 'flex';
        feedResultsCount.textContent = 'Showing 0 updates';
        return;
    }
    
    feedEmpty.style.display = 'none';
    feedResultsCount.textContent = `Showing ${filteredUpdates.length} update${filteredUpdates.length === 1 ? '' : 's'}`;
    
    // Group updates by date for display
    const groups = {};
    filteredUpdates.forEach(update => {
        if (!groups[update.date]) {
            groups[update.date] = [];
        }
        groups[update.date].push(update);
    });
    
    // Render each date group
    Object.keys(groups).forEach(date => {
        const dateGroupDiv = document.createElement('div');
        dateGroupDiv.className = 'date-group';
        
        const heading = document.createElement('h4');
        heading.className = 'date-heading';
        heading.textContent = date;
        dateGroupDiv.appendChild(heading);
        
        const cardsContainer = document.createElement('div');
        cardsContainer.className = 'update-cards-container';
        
        groups[date].forEach(update => {
            const card = document.createElement('article');
            card.className = `update-card glass-panel ${selectedUpdateId === update.id ? 'selected' : ''}`;
            card.id = `card-${update.id}`;
            card.setAttribute('tabindex', '0');
            
            // Map types to lowercase for styling class
            const badgeClass = update.type.toLowerCase();
            
            card.innerHTML = `
                <div class="update-card-header">
                    <div class="card-meta-left">
                        <span class="badge ${badgeClass}">${update.type}</span>
                    </div>
                    <button class="quick-tweet-btn" title="Tweet this update" aria-label="Tweet this update">
                        <svg class="icon" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                        </svg>
                    </button>
                </div>
                <div class="update-card-content">
                    ${update.descriptionHtml}
                </div>
            `;
            
            // Selection events
            card.addEventListener('click', (e) => {
                // If quick tweet button is clicked, select it and focus composer
                if (e.target.closest('.quick-tweet-btn')) {
                    selectUpdate(update);
                    focusComposer();
                } else {
                    selectUpdate(update);
                }
            });
            
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectUpdate(update);
                }
            });
            
            cardsContainer.appendChild(card);
        });
        
        dateGroupDiv.appendChild(cardsContainer);
        feedContent.appendChild(dateGroupDiv);
    });
}

function selectUpdate(update) {
    // Deselect current
    if (selectedUpdateId) {
        const prevSelected = document.getElementById(`card-${selectedUpdateId}`);
        if (prevSelected) prevSelected.classList.remove('selected');
    }
    
    // Select new
    selectedUpdateId = update.id;
    const card = document.getElementById(`card-${selectedUpdateId}`);
    if (card) card.classList.add('selected');
    
    // Update Composer Panel
    loadUpdateIntoComposer(update);
}

// ----------------------------------------------------
// TWEET HUB / COMPOSER
// ----------------------------------------------------
function loadUpdateIntoComposer(update) {
    tweetPlaceholder.style.display = 'none';
    tweetComposer.style.display = 'flex';
    tweetActiveBadge.style.display = 'inline-block';
    
    composerUpdateType.textContent = update.type;
    composerUpdateType.className = `update-type-pill badge ${update.type.toLowerCase()}`;
    composerUpdateDate.textContent = update.date;
    
    composerOriginalPreview.innerHTML = update.descriptionHtml;
    composerOriginalLink.href = update.link;
    
    // Generate draft
    const draftText = generateDraftTweet(update);
    tweetTextarea.value = draftText;
    
    // Run validation & counter
    validateTweetLength();
}

function generateDraftTweet(update) {
    const header = `BigQuery Update (${update.date}) - ${update.type}:\n`;
    const hashtag = `\n#BigQuery #GoogleCloud`;
    const link = `\nRead more: ${update.link}`;
    
    // Max characters available for description
    const maxDescLength = 280 - header.length - link.length - hashtag.length;
    
    let description = update.descriptionText;
    // Strip double line breaks and clean whitespace
    description = description.replace(/\s+/g, ' ').trim();
    
    // If description is longer than what remains of 280 characters, truncate
    if (description.length > maxDescLength) {
        description = description.substring(0, maxDescLength - 3) + '...';
    }
    
    return `${header}${description}${link}${hashtag}`;
}

function handleTweetTextareaInput() {
    validateTweetLength();
}

function validateTweetLength() {
    const text = tweetTextarea.value;
    const len = text.length;
    
    charCount.textContent = `${len} / 280`;
    
    // Update Progress Ring
    const percentage = Math.min(len / 280, 1);
    const offset = progressRingCircumference - (percentage * progressRingCircumference);
    
    progressRingBar.style.strokeDashoffset = offset;
    
    // Style adjustments based on limits
    if (len > 280) {
        progressRingBar.style.stroke = 'var(--accent-danger)';
        charCount.style.color = 'var(--accent-danger)';
        charWarningMsg.style.display = 'inline-block';
        btnSendTweet.disabled = true;
        btnSendTweet.style.opacity = '0.5';
    } else {
        if (len >= 260) {
            progressRingBar.style.stroke = 'var(--accent-warning)';
            charCount.style.color = 'var(--accent-warning)';
        } else {
            progressRingBar.style.stroke = 'var(--color-blue)';
            charCount.style.color = 'var(--text-secondary)';
        }
        charWarningMsg.style.display = 'none';
        btnSendTweet.disabled = false;
        btnSendTweet.style.opacity = '1';
    }
}

function focusComposer() {
    tweetTextarea.focus();
    // Smooth scroll to composer on mobile
    if (window.innerWidth <= 1024) {
        document.getElementById('tweet-station').scrollIntoView({ behavior: 'smooth' });
    }
}

async function copyTweetText() {
    const text = tweetTextarea.value;
    try {
        await navigator.clipboard.writeText(text);
        showToast('Tweet copied to clipboard!', 'success');
    } catch (err) {
        showToast('Failed to copy text. Please select manually.', 'error');
    }
}

function launchTweetIntent() {
    const text = tweetTextarea.value;
    if (text.length > 280) {
        showToast('Please shorten your tweet to fit the 280-character limit.', 'error');
        return;
    }
    
    const encodedText = encodeURIComponent(text);
    const twitterUrl = `https://twitter.com/intent/tweet?text=${encodedText}`;
    window.open(twitterUrl, '_blank', 'noopener,noreferrer');
    showToast('Redirecting to Twitter...', 'info');
}

// ----------------------------------------------------
// STATE & HELPERS
// ----------------------------------------------------
function setLoadingState(isLoading) {
    if (isLoading) {
        refreshIcon.classList.add('spinning');
        btnRefresh.disabled = true;
        feedSkeleton.style.display = 'flex';
        feedContent.style.display = 'none';
        feedError.style.display = 'none';
        feedEmpty.style.display = 'none';
    } else {
        refreshIcon.classList.remove('spinning');
        btnRefresh.disabled = false;
        feedSkeleton.style.display = 'none';
        feedContent.style.display = 'block';
    }
}

function showErrorState(msg) {
    feedSkeleton.style.display = 'none';
    feedContent.style.display = 'none';
    feedEmpty.style.display = 'none';
    
    feedError.style.display = 'flex';
    errorMessage.textContent = msg;
    showToast(msg, 'error');
}

function resetFilters() {
    searchInput.value = '';
    filterType.value = 'all';
    applyFiltersAndRender();
}

// Animates counting up numbers on dashboard
function animateCounter(element, targetValue) {
    if (!element) return;
    
    let startTimestamp = null;
    const duration = 600; // ms
    const startValue = 0;
    
    const step = (timestamp) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const progress = Math.min((timestamp - startTimestamp) / duration, 1);
        const currentValue = Math.floor(progress * (targetValue - startValue) + startValue);
        element.textContent = currentValue;
        
        if (progress < 1) {
            window.requestAnimationFrame(step);
        } else {
            element.textContent = targetValue;
        }
    };
    
    window.requestAnimationFrame(step);
}

function updateStats() {
    // Unique dates
    const uniqueDates = new Set(allUpdates.map(u => u.date)).size;
    
    // Counts by type
    const features = allUpdates.filter(u => u.type.toLowerCase() === 'feature').length;
    const announcements = allUpdates.filter(u => u.type.toLowerCase() === 'announcement').length;
    const issues = allUpdates.filter(u => u.type.toLowerCase() === 'issue').length;
    
    animateCounter(valDays, uniqueDates);
    animateCounter(valFeatures, features);
    animateCounter(valAnnouncements, announcements);
    animateCounter(valIssues, issues);
}

// Toast Notifications System
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let iconSvg = '';
    if (type === 'success') {
        iconSvg = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--accent-success)"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`;
    } else if (type === 'error') {
        iconSvg = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--accent-danger)"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`;
    } else {
        iconSvg = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--color-blue)"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
    }
    
    toast.innerHTML = `
        ${iconSvg}
        <span>${message}</span>
    `;
    
    toastContainer.appendChild(toast);
    
    // Slide out and destroy after 3s
    setTimeout(() => {
        toast.style.animation = 'slideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) reverse forwards';
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 3000);
}
