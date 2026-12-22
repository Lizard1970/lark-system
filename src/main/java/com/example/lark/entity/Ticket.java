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
 * 工单主表 t_ticket
 *
 * 状态流转：PENDING(待处理，无处理人) → PROCESSING(处理中) → CLOSED(已关闭)
 * 转派只改 handler_id，状态保持 PROCESSING。
 */
@Data
@TableName("t_ticket")
public class Ticket {

    @TableId(type = IdType.AUTO)
    private Long id;

    /** 工单号，如 TK20261221001 */
    private String ticketNo;

    private String title;

    /** 问题描述，可空 */
    private String description;

    /** IT/ACCOUNT/HR/FINANCE/OFFICE/OTHER */
    private String type;

    /** LOW/NORMAL/HIGH/URGENT */
    private String priority;

    /** PENDING/PROCESSING/CLOSED */
    private String status;

    /** 提交人 */
    private Long creatorId;
    private String creatorName;

    /** 处理人；为 null 表示还在工单池里等人接单 */
    private Long handlerId;
    private String handlerName;

    /** 关闭说明（处理结果） */
    private String closeRemark;

    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createTime;

    @JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")
    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updateTime;
}
