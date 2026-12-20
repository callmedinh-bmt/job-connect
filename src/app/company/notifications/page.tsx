import { requirePageActor } from "@/lib/session";
import { listNotifications, unreadCount } from "@/modules/notification/service";
import { PageHeader } from "@/components/shared/page-header";
import { NotificationList } from "@/components/notifications/notification-list";

interface PageProps {
    searchParams: Promise<{ unread?: string }>;
}

export default async function CompanyNotificationsPage({ searchParams }: PageProps) {
    const [actor, sp] = await Promise.all([requirePageActor("COMPANY"), searchParams]);
    const initialUnreadOnly = sp.unread === "1" || sp.unread === "true";

    const [page, unread] = await Promise.all([
        listNotifications(actor.id, { unreadOnly: initialUnreadOnly, limit: 20 }),
        unreadCount(actor.id),
    ]);

    const items = page.items.map((item) => ({
        id: item.id,
        type: item.type,
        title: item.title,
        body: item.body,
        link: item.link,
        readAt: item.readAt ? item.readAt.toISOString() : null,
        createdAt: item.createdAt.toISOString(),
    }));

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                title="Thông báo"
                description="Theo dõi cập nhật về bài toán, hồ sơ ứng tuyển, bài nộp, lịch phỏng vấn và trạng thái xác minh doanh nghiệp."
            />
            <NotificationList
                initialItems={items}
                initialNextCursor={page.nextCursor}
                initialUnreadCount={unread}
                initialUnreadOnly={initialUnreadOnly}
                basePath="/company"
            />
        </div>
    );
}
