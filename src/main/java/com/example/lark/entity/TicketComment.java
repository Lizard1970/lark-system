package com.example.lark.entity;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.fasterxml.jackson.annotation.JsonFormat;
import lombok.Data;

import java.time.LocalDateTime;

/**
 * 工单评论 / 追问 t_ticket_comment
 *
 * 和 t_ticket_flow 的区别：
 * - flow 记系统动作（接单、转派、关闭），由后端自动写，给审计用；
 * - comment 是人说的话（追问、补充、回复），给沟通用。
 * 两者都按时间正序展示，但分成两块，避免"人的话"被系统动作淹没。
 */
@Data
@TableName("t_ticket_comment")
public class TicketComment {

    @TableId(type = IdType.AUTO)
    private Long id;

    private Long ticketId;

    /** 评论正文，前端统一按纯文本展示（渲染前 escapeHtml） */
    private String content;

    private Long authorId;
    private String authorName;

    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;
}
