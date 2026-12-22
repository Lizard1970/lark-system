package com.example.lark.vo;

import com.example.lark.entity.Ticket;
import com.example.lark.entity.TicketComment;
import com.example.lark.entity.TicketFlow;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.util.List;

/**
 * 工单详情：主表字段 + 流转时间线 + 评论 + 操作权限。
 *
 * 为什么权限位也由后端下发：前端按钮能不能点，最终必须是后端说了算。
 * 前端拿这些布尔值只是"提前把按钮置灰"，真正的拦截在 Service 里，
 * 但两者用同一套判断逻辑，就不会出现"按钮能点但点了报错"的体验。
 */
@Data
@EqualsAndHashCode(callSuper = true)
public class TicketDetailVO extends Ticket {

    private List<TicketFlow> flows;

    private List<TicketComment> comments;

    /** 能否接单：待处理且无处理人 */
    private boolean canClaim;

    /** 能否转派 / 关闭：我是当前处理人且未关闭 */
    private boolean canTransfer;

    private boolean canClose;

    /** 能否撤回：我提交的、还没人接 */
    private boolean canCancel;

    /** 能否评论：除了自己撤回掉的，都允许追问 */
    private boolean canComment;
}
