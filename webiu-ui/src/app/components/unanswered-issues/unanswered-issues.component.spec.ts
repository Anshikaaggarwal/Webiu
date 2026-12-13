import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {
  UnansweredIssue,
  UnansweredIssuesComponent,
} from './unanswered-issues.component';

function issue(repo: string, number: number, ageDays: number): UnansweredIssue {
  return {
    title: `Issue ${number}`,
    url: `https://github.com/c2siorg/${repo}/issues/${number}`,
    number,
    repo,
    author: 'someone',
    labels: [{ name: 'bug', color: 'd73a4a' }],
    createdAt: '2026-11-01T00:00:00Z',
    ageDays,
  };
}

describe('UnansweredIssuesComponent', () => {
  let fixture: ComponentFixture<UnansweredIssuesComponent>;
  let component: UnansweredIssuesComponent;
  let http: HttpTestingController;

  const url = (days: number) =>
    (req: { url: string; params: { get(k: string): string | null } }) =>
      req.url.endsWith('/api/v1/issues/unanswered') &&
      req.params.get('days') === String(days);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UnansweredIssuesComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(UnansweredIssuesComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('should request 7 days by default and group issues by repo, oldest first', () => {
    http.expectOne(url(7)).flush({
      days: 7,
      total: 3,
      issues: [issue('Webiu', 1, 10), issue('RayZed', 2, 40), issue('Webiu', 3, 25)],
    });
    fixture.detectChanges();

    expect(component.groups.map((g) => g.repo)).toEqual(['RayZed', 'Webiu']);
    expect(component.groups[1].issues.map((i) => i.number)).toEqual([3, 1]);

    const titles = Array.from(
      fixture.nativeElement.querySelectorAll('.unanswered__title'),
    ).map((el) => (el as HTMLElement).textContent?.trim());
    expect(titles).toEqual(['Issue 2', 'Issue 3', 'Issue 1']);
  });

  it('should reload when the number of days changes', () => {
    http.expectOne(url(7)).flush({ days: 7, total: 0, issues: [] });

    const select: HTMLSelectElement =
      fixture.nativeElement.querySelector('#unanswered-days');
    select.value = '30';
    select.dispatchEvent(new Event('change'));

    http.expectOne(url(30)).flush({ days: 30, total: 0, issues: [] });
    expect(component.days).toBe(30);
  });

  it('should say when only the oldest results are shown', () => {
    http.expectOne(url(7)).flush({
      days: 7,
      total: 150,
      issues: [issue('Webiu', 1, 10)],
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('showing the 1 oldest');
  });

  it('should show an empty message when nothing is waiting', () => {
    http.expectOne(url(7)).flush({ days: 7, total: 0, issues: [] });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(
      'Every issue older than 7 days has had a reply.',
    );
  });

  it('should show an error with a GitHub link when the request fails', () => {
    http.expectOne(url(7)).flush('boom', { status: 500, statusText: 'Error' });
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain("Couldn't load issues right now.");
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector(
      '.unanswered__status--error a',
    );
    expect(link.href).toContain('github.com/search');
  });

  it('should format ages readably', () => {
    http.expectOne(url(7)).flush({ days: 7, total: 0, issues: [] });
    expect(component.formatAge(0)).toBe('today');
    expect(component.formatAge(1)).toBe('1 day');
    expect(component.formatAge(45)).toBe('45 days');
    expect(component.formatAge(90)).toBe('3 months');
    expect(component.formatAge(800)).toBe('2 years');
  });
});
