import { Component, OnInit, inject, PLATFORM_ID, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { ToastrService } from 'ngx-toastr';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { environment } from '../../../environments/environment';
import { LoadingSpinnerComponent } from '../../shared/loading-spinner/loading-spinner.component';

export type DatePreset = '' | '30d' | '3m' | '6m' | 'year' | 'custom';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Formats a date as YYYY-MM-DD in local time (what <input type="date"> uses). */
function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

@Component({
  selector: 'app-contributor-search',
  standalone: true,
  imports: [FormsModule, CommonModule, LoadingSpinnerComponent],
  templateUrl: './contributor-search.component.html',
  styleUrls: ['./contributor-search.component.scss'],
})
export class ContributorSearchComponent implements OnInit {
  private platformId = inject(PLATFORM_ID);
  username = '';
  issues: any[] = [];
  pullRequests: any[] = [];
  uniqueRepositories: string[] = [];
  filteredIssues: any[] = [];
  filteredPullRequests: any[] = [];
  errorMessage = '';
  loading = false;
  activeView: 'issues' | 'pullRequests' = 'issues';
  selectedStatus = '';
  selectedSort = 'updated-desc';
  selectedRepo = '';
  /** Inclusive date range on created_at, as YYYY-MM-DD (local time). */
  dateFrom: string | null = null;
  dateTo: string | null = null;
  datePreset: DatePreset = '';
  dateError = '';
  userProfile: {
    login: string;
    avatar_url: string;
    html_url: string;
    name: string | null;
    bio: string | null;
    location: string | null;
    followers: number;
    following: number;
    created_at: string;
  } | null = null;
  private apiUrl = `${environment.serverUrl}/api/v1/contributor`;
  private userUrl = `${environment.serverUrl}/api/v1/user`;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private http = inject(HttpClient);
  private toastr = inject(ToastrService);
  private destroyRef = inject(DestroyRef);

  ngOnInit() {
    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.dateFrom = this.validDate(params['from']);
        this.dateTo = this.validDate(params['to']);
        this.datePreset = this.dateFrom || this.dateTo ? 'custom' : '';

        const param = params['username']?.trim();
        if (param && param !== this.username) {
          this.username = param;
          this.fetchUserData();
        } else if (this.userProfile) {
          this.applyFilters();
        }
      });
  }

  onSearch() {
    this.username = this.username.trim();
    if (!this.username) {
      this.errorMessage = 'Please enter a username';
      return;
    }

    this.router.navigate([], {
      queryParams: {
        username: this.username,
        from: this.dateFrom || null,
        to: this.dateTo || null,
      },
      queryParamsHandling: 'merge',
    });

    this.fetchUserData();
  }

  private validDate(value: unknown): string | null {
    return typeof value === 'string' && ISO_DATE.test(value) ? value : null;
  }

  /** Today as YYYY-MM-DD, used as the max of the date inputs. */
  get today(): string {
    return toIsoDate(new Date());
  }

  get hasDateRange(): boolean {
    return !!(this.dateFrom || this.dateTo) && !this.dateError;
  }

  onPresetChange(event: Event): void {
    const preset = (event.target as HTMLSelectElement).value as DatePreset;
    this.datePreset = preset;
    if (preset === 'custom') {
      return;
    }

    const now = new Date();
    let from: Date | null = null;
    if (preset === '30d') {
      from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
    } else if (preset === '3m' || preset === '6m') {
      const months = preset === '3m' ? 3 : 6;
      from = new Date(now.getFullYear(), now.getMonth() - months, now.getDate());
    } else if (preset === 'year') {
      from = new Date(now.getFullYear(), 0, 1);
    }

    this.dateFrom = from ? toIsoDate(from) : null;
    this.dateTo = from ? toIsoDate(now) : null;
    this.onDatesUpdated();
  }

  onDateChange(): void {
    this.dateFrom = this.dateFrom || null;
    this.dateTo = this.dateTo || null;
    this.datePreset = this.dateFrom || this.dateTo ? 'custom' : '';
    this.onDatesUpdated();
  }

  clearDates(): void {
    this.dateFrom = null;
    this.dateTo = null;
    this.datePreset = '';
    this.onDatesUpdated();
  }

  /** Re-filters and keeps the range in the URL so it survives a reload. */
  private onDatesUpdated(): void {
    this.applyFilters();
    this.router.navigate([], {
      queryParams: { from: this.dateFrom, to: this.dateTo },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Keeps items created inside [from 00:00, to 23:59:59.999], local time. */
  private filterByDate(items: any[]): any[] {
    this.dateError = '';
    if (!this.dateFrom && !this.dateTo) {
      return items;
    }
    if (this.dateFrom && this.dateTo && this.dateFrom > this.dateTo) {
      this.dateError = 'Start date is after end date';
      return items;
    }

    const start = this.dateFrom
      ? new Date(`${this.dateFrom}T00:00:00`).getTime()
      : -Infinity;
    const end = this.dateTo
      ? new Date(`${this.dateTo}T23:59:59.999`).getTime()
      : Infinity;

    return items.filter((item) => {
      const created = new Date(item.created_at).getTime();
      return created >= start && created <= end;
    });
  }

  get rangeSummary(): {
    prsOpened: number;
    prsMerged: number;
    issuesOpened: number;
  } {
    return {
      prsOpened: this.filteredPullRequests.length,
      prsMerged: this.filteredPullRequests.filter((pr) => pr.merged_at).length,
      issuesOpened: this.filteredIssues.length,
    };
  }

  private async fetchUserData() {
    this.loading = true;
    this.errorMessage = '';
    this.userProfile = null;

    try {
      const [statsResponse, userProfileResponse] = await Promise.all([
        firstValueFrom(this.http.get<any>(`${this.apiUrl}/stats/${this.username}`)),
        firstValueFrom(this.http.get<any>(`${this.userUrl}/profile/${this.username}`)),
      ]);

      this.issues = statsResponse.issues;
      this.pullRequests = statsResponse.pullRequests;

      this.userProfile = {
        login: userProfileResponse.login,
        avatar_url: userProfileResponse.avatar_url,
        html_url: userProfileResponse.html_url,
        name: userProfileResponse.name,
        bio: userProfileResponse.bio,
        location: userProfileResponse.location,
        followers: userProfileResponse.followers || 0,
        following: userProfileResponse.following || 0,
        created_at: userProfileResponse.created_at,
      };

      this.extractRepositories();
      this.applyFilters();
      this.toastr.success(`Found developer data for ${this.username}`, 'Success');
    } catch (err: any) {
      const msg = err?.userMessage || err?.error?.message || 'Failed to fetch contributor data. Please check the username and try again.';
      this.errorMessage = msg;
      this.toastr.error(msg, 'Error');
    } finally {
      this.loading = false;
    }
  }

  extractRepositories() {
    const allRepos = [
      ...new Set([
        ...this.issues.map((issue) => issue.repository_url.split('/').pop()),
        ...this.pullRequests.map((pr) => pr.repository_url.split('/').pop()),
      ]),
    ];
    this.uniqueRepositories = allRepos;
  }

  onRepoFilterChange(event: Event) {
    this.selectedRepo = (event.target as HTMLSelectElement).value;
    this.applyFilters();
  }

  onStatusFilterChange(event: Event) {
    this.selectedStatus = (event.target as HTMLSelectElement).value;
    this.applyFilters();
  }

  onSortChange(event: Event) {
    this.selectedSort = (event.target as HTMLSelectElement).value;
    this.applyFilters();
  }

  applyFilters() {
    // Filter by repository
    let filteredIssues = this.selectedRepo
      ? this.issues.filter((issue) => issue.repository_url.split('/').pop() === this.selectedRepo)
      : [...this.issues];

    let filteredPRs = this.selectedRepo
      ? this.pullRequests.filter((pr) => pr.repository_url.split('/').pop() === this.selectedRepo)
      : [...this.pullRequests];

    // Filter by status
    if (this.selectedStatus === 'open') {
      filteredIssues = filteredIssues.filter((issue) => !issue.closed_at);
      filteredPRs = filteredPRs.filter((pr) => !pr.closed_at);
    } else if (this.selectedStatus === 'closed') {
      filteredIssues = filteredIssues.filter((issue) => issue.closed_at);
      filteredPRs = filteredPRs.filter((pr) => pr.closed_at && !pr.merged_at);
    } else if (this.selectedStatus === 'merged') {
      filteredIssues = []; // Issues cannot be merged
      filteredPRs = filteredPRs.filter((pr) => pr.merged_at);
    } else if (this.selectedStatus === 'draft') {
      filteredIssues = []; // Issues cannot be drafts (usually)
      filteredPRs = filteredPRs.filter((pr) => pr.draft);
    }

    // Filter by date range (created_at)
    filteredIssues = this.filterByDate(filteredIssues);
    filteredPRs = this.filterByDate(filteredPRs);

    // Apply sorting
    this.filteredIssues = this.sortItems(filteredIssues, this.selectedSort);
    this.filteredPullRequests = this.sortItems(filteredPRs, this.selectedSort);
  }

  sortItems(items: any[], sortBy: string): any[] {
    const sorted = [...items];

    switch (sortBy) {
      case 'updated-desc':
        return sorted.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
      case 'updated-asc':
        return sorted.sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime());
      case 'created-desc':
        return sorted.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      case 'created-asc':
        return sorted.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      case 'title-asc':
        return sorted.sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
      case 'title-desc':
        return sorted.sort((a, b) => b.title.toLowerCase().localeCompare(a.title.toLowerCase()));
      default:
        return sorted;
    }
  }

  getPrStatusClass(pr: any): string {
    if (pr.merged_at) return 'merged';
    if (pr.closed_at) return 'closed-pr';
    if (pr.draft) return 'draft';
    return 'open';
  }

  getPrIconClass(pr: any): string {
    if (pr.merged_at) return 'fas fa-code-branch';
    if (pr.closed_at) return 'fas fa-ban'; // Changed from fa-times-circle to fa-ban which is cleaner
    if (pr.draft) return 'far fa-file-alt';
    return 'fas fa-code-branch';
  }

  toggleView(view: 'issues' | 'pullRequests') {
    this.activeView = view;
  }

  openGitHubProfile(url: string) {
    if (url && isPlatformBrowser(this.platformId)) {
      window.open(url, '_blank');
    }
  }

  formatLastUpdated(date: string): string {
    const updatedAt = new Date(date);
    const now = new Date();
    const diffMs = now.getTime() - updatedAt.getTime();
    const diffSec = Math.round(diffMs / 1000);
    const diffMin = Math.round(diffSec / 60);
    const diffHr  = Math.round(diffMin / 60);
    const diffDay = Math.round(diffHr / 24);
    const diffMon = Math.round(diffDay / 30);
    const diffYr  = Math.round(diffDay / 365);

    // Use native Intl.RelativeTimeFormat — same output as date-fns formatDistanceToNow
    const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

    if (diffSec < 60)  return rtf.format(-diffSec, 'second');
    if (diffMin < 60)  return rtf.format(-diffMin, 'minute');
    if (diffHr  < 24)  return rtf.format(-diffHr,  'hour');
    if (diffDay < 30)  return rtf.format(-diffDay, 'day');
    if (diffMon < 12)  return rtf.format(-diffMon, 'month');
    return rtf.format(-diffYr, 'year');
  }
  get hasData(): boolean {
    return (
      this.filteredIssues.length > 0 || this.filteredPullRequests.length > 0
    );
  }

  get openIssues(): number {
    return this.issues.filter((i) => !i.closed_at).length;
  }

  get closedIssues(): number {
    return this.issues.filter((i) => i.closed_at).length;
  }

  get openPRs(): number {
    return this.pullRequests.filter((pr) => !pr.closed_at).length;
  }

  get mergedOrClosedPRs(): number {
    return this.pullRequests.filter((pr) => pr.closed_at).length;
  }

  get memberSince(): string {
    if (!this.userProfile?.created_at) return '';
    const date = new Date(this.userProfile.created_at);
    return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  }
}