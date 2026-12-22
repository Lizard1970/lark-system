-- ============================================================
-- 工单处理模块建表 + 测试数据（PostgreSQL）
-- 在 lark 库执行：psql -U postgres -d lark -f docs/ticket-schema.sql
-- ============================================================

-- ---------- 工单主表 ----------
CREATE TABLE IF NOT EXISTS t_ticket (
    id            BIGSERIAL    PRIMARY KEY,
    ticket_no     VARCHAR(32)  NOT NULL UNIQUE,
    title         VARCHAR(200) NOT NULL,
    description   TEXT,
    type          VARCHAR(20)  NOT NULL DEFAULT 'OTHER',
    priority      VARCHAR(20)  NOT NULL DEFAULT 'NORMAL',
    status        VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
    creator_id    BIGINT,
    creator_name  VARCHAR(50),
    handler_id    BIGINT,
    handler_name  VARCHAR(50),
    close_remark  VARCHAR(500),
    create_time   TIMESTAMP    NOT NULL DEFAULT now(),
    update_time   TIMESTAMP    NOT NULL DEFAULT now()
);

COMMENT ON TABLE  t_ticket IS '工单主表';
COMMENT ON COLUMN t_ticket.type     IS 'IT/ACCOUNT/HR/FINANCE/OFFICE/OTHER';
COMMENT ON COLUMN t_ticket.priority IS 'LOW/NORMAL/HIGH/URGENT';
COMMENT ON COLUMN t_ticket.status   IS 'PENDING待处理 PROCESSING处理中 CLOSED已关闭';
COMMENT ON COLUMN t_ticket.handler_id IS '处理人id，NULL 表示在工单池待接单';

CREATE INDEX IF NOT EXISTS idx_ticket_pool    ON t_ticket (status, handler_id);
CREATE INDEX IF NOT EXISTS idx_ticket_handler ON t_ticket (handler_id, status);

-- ---------- 工单流转记录 ----------
CREATE TABLE IF NOT EXISTS t_ticket_flow (
    id            BIGSERIAL    PRIMARY KEY,
    ticket_id     BIGINT       NOT NULL,
    action        VARCHAR(20)  NOT NULL,
    operator_id   BIGINT,
    operator_name VARCHAR(50),
    remark        VARCHAR(500),
    create_time   TIMESTAMP    NOT NULL DEFAULT now()
);

COMMENT ON TABLE  t_ticket_flow IS '工单流转记录（详情页时间线）';
COMMENT ON COLUMN t_ticket_flow.action IS 'CLAIM接单 TRANSFER转派 CLOSE关闭';

CREATE INDEX IF NOT EXISTS idx_flow_ticket ON t_ticket_flow (ticket_id);

-- ============================================================
-- 测试数据
-- 先把下面的 1 / 10 换成你自己的用户 id：
--   SELECT id, username FROM t_user;
-- handler_id 必须等于你登录账号的 id，工单才会出现在「处理中」页签。
-- ============================================================

-- 工单池：3 条无人接单
INSERT INTO t_ticket
(ticket_no, title, description, type, priority, status, creator_id, creator_name, handler_id, handler_name)
VALUES
('TK20261221001', 'VPN 频繁断线', '在家办公连接公司 VPN 每十几分钟断开一次。', 'IT',      'HIGH',   'PENDING', 1, '梁宗挺', NULL, NULL),
('TK20261221002', '申请开通 Git 仓库权限', '新入职同事需要 k8s-demo 仓库的 developer 权限。', 'ACCOUNT', 'NORMAL', 'PENDING', 1, '梁宗挺', NULL, NULL),
('TK20261221003', '会议室投影仪无信号', '3 楼会议室 HDMI 接投影仪无信号，急。', 'OFFICE',  'URGENT', 'PENDING', 1, '梁宗挺', NULL, NULL);

-- 处理中（把 10 换成你登录账号 id）
INSERT INTO t_ticket
(ticket_no, title, description, type, priority, status, creator_id, creator_name, handler_id, handler_name)
VALUES
('TK20261220008', '报销单审批流卡住', '差旅报销单提交后一直停在部门审批节点。', 'FINANCE', 'NORMAL', 'PROCESSING', 1, '梁宗挺', 10, '当前登录用户');

-- 已关闭（把 10 换成你登录账号 id）
INSERT INTO t_ticket
(ticket_no, title, description, type, priority, status, creator_id, creator_name, handler_id, handler_name, close_remark)
VALUES
('TK20261219003', '邮箱容量已满', '清理邮件并调整配额后恢复正常。', 'IT', 'LOW', 'CLOSED', 1, '梁宗挺', 10, '当前登录用户', '已清理历史邮件并扩容到 5G。');
