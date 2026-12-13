import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { environment } from '../../../environments/environment';

export interface UnansweredIssue {
  title: string;
  url: string;
  number: number;
  repo: string;
  author: string | null;
  labels: { name: string; color: string }[];
  createdAt: string;
  ageDays: number;
}

export interface UnansweredIssuesResponse {
  days: number;
  total: number;
  issues: UnansweredIssue[];
}

export interface RepoGroup {
  repo: string;
  issues: UnansweredIssue[];
}

@Component({
  selector: 'app-unanswered-issues',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './unanswered-issues.component.html',
  styleUrls: ['./unanswered-issues.component.scss'],
})
export class UnansweredIssuesComponent implements OnInit {
  private http = inject(HttpClient);
  private destroyRef = inject(DestroyRef);

  readonly dayOptions = [7, 14, 30, 90];
  days = 7;
  groups: RepoGroup[] = [];
  total = 0;
  shown = 0;
  loading = true;
  error = false;

  ngOnInit(): void {
    this.load();
  }

  onDaysChange(event: Event): void {
    this.days = Number((event.target as HTMLSelectElement).value) || 7;
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = false;
    this.http
      .get<UnansweredIssuesResponse>(
        `${environment.serverUrl}/api/v1/issues/unanswered`,
        { params: { days: this.days } },
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          const issues = res?.issues ?? [];
          this.groups = this.groupByRepo(issues);
          this.total = res?.total ?? issues.length;
          this.shown = issues.length;
          this.loading = false;
        },
        error: () => {
          this.groups = [];
          this.total = 0;
          this.shown = 0;
          this.error = true;
          this.loading = false;
        },
      });
  }

  /** Groups issues by repo; repos with the oldest waiting issue come first. */
  groupByRepo(issues: UnansweredIssue[]): RepoGroup[] {
    const byRepo = new Map<string, UnansweredIssue[]>();
    for (const issue of issues) {
      const list = byRepo.get(issue.repo) ?? [];
      list.push(issue);
      byRepo.set(issue.repo, list);
    }
    return Array.from(byRepo.entries())
      .map(([repo, list]) => ({
        repo,
        issues: [...list].sort((a, b) => b.ageDays - a.ageDays),
      }))
      .sort((a, b) => b.issues[0].ageDays - a.issues[0].ageDays);
  }

  formatAge(days: number): string {
    if (days < 1) return 'today';
    if (days < 60) return days === 1 ? '1 day' : `${days} days`;
    const months = Math.floor(days / 30);
    if (months < 24) return `${months} months`;
    return `${Math.floor(days / 365)} years`;
  }

  get githubSearchUrl(): string {
    const q = `org:c2siorg is:issue is:open comments:0 sort:created-asc`;
    return `https://github.com/search?q=${encodeURIComponent(q)}&type=issues`;
  }
}
